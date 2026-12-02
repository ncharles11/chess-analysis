import { Chess } from 'chess.js';
import { beforeAll, describe, expect, it } from 'vitest';
import { createAnalyzeGame, createImportPgn, type OpeningBook } from '@/application';
import {
  CLASSIFICATIONS,
  DEFAULT_ANALYSIS_CONFIG,
  createAnalysisConfig,
  moveAccuracy,
  type Fen,
  type GameRecord,
  type PositionEvaluation,
} from '@/domain';
import { loadStaticOpeningBook } from '@/infrastructure/opening/StaticOpeningBook';
import { ChessJsPgnParser } from '@/infrastructure/pgn/ChessJsPgnParser';
import { FakeEngine, line } from '@tests/helpers/FakeEngine';
import { readEvaluationFixture, readFixture } from '@tests/helpers/fixtures';

/**
 * Use-case level tests: real PgnParser + real StaticOpeningBook + FakeEngine
 * (tests/helpers/FakeEngine.ts). No worker, no browser.
 */
const importPgn = createImportPgn({ pgnParser: new ChessJsPgnParser() });
const config = DEFAULT_ANALYSIS_CONFIG;

describe('importPgn use case', () => {
  it('imports the first game of a PGN', () => {
    const game = importPgn(readFixture('games/opera-game.pgn'));
    expect(game.plies).toHaveLength(33);
  });
});

/** Scripted engine: the first two legal moves at a small, stable eval. */
const scriptedEvaluation = (fen: Fen): PositionEvaluation => {
  const moves = new Chess(fen).moves({ verbose: true }).map((m) => m.lan);
  return {
    fen,
    depth: 16,
    lines: moves.slice(0, 2).map((move, i) => line(i + 1, move, 20 - 10 * i)),
    terminal: null,
  };
};

/** 1.e4 e5 2.Nf3 d6 3.d4 Bg4 4.dxe5 are all lichess chess-openings positions; 4...Bxf3 is not. */
const OPERA_BOOK_PLIES = 7;

const noBook: OpeningBook = { isBookPosition: () => false, lookup: () => null };

describe('analyzeGame use case', () => {
  let opera: GameRecord;
  let book: OpeningBook;
  beforeAll(async () => {
    opera = importPgn(readFixture('games/opera-game.pgn'));
    book = await loadStaticOpeningBook();
  });

  it('runs exactly plies + 1 engine searches, in order', async () => {
    const game = importPgn('1. e4 e5 2. Nf3 Nc6 *');
    const engine = new FakeEngine(scriptedEvaluation);
    const analysis = await createAnalyzeGame({ engine, openingBook: noBook })({ game, config });
    expect(engine.calls).toEqual([game.initialFen, ...game.plies.map((p) => p.fenAfter)]);
    expect(analysis.positions).toHaveLength(game.plies.length + 1);
    expect(analysis.plies).toHaveLength(game.plies.length);
  });

  it('does not search terminal positions (final Rd8# → terminal checkmate)', async () => {
    const engine = new FakeEngine(scriptedEvaluation);
    const analysis = await createAnalyzeGame({ engine, openingBook: book })({
      game: opera,
      config,
    });
    const finalFen = opera.plies.at(-1)!.fenAfter;
    expect(engine.calls).toHaveLength(opera.plies.length); // N + 1 − the terminal one
    expect(engine.calls).not.toContain(finalFen);
    expect(analysis.positions.at(-1)).toMatchObject({
      fen: finalFen,
      terminal: 'checkmate',
      lines: [],
    });
  });

  it('reports progress done = 1..total', async () => {
    const game = importPgn('1. d4 d5 2. c4 *');
    const progress: number[] = [];
    await createAnalyzeGame({ engine: new FakeEngine(scriptedEvaluation), openingBook: noBook })({
      game,
      config,
      onProgress: ({ done, total }) => {
        expect(total).toBe(game.plies.length + 1);
        progress.push(done);
      },
    });
    expect(progress).toEqual([0, 1, 2, 3, 4]);
  });

  it('forwards engine search progress (depth within a position) for every searched position', async () => {
    const game = importPgn('1. d4 d5 2. c4 *');
    const events: [number, number, number, number][] = [];
    await createAnalyzeGame({ engine: new FakeEngine(scriptedEvaluation), openingBook: noBook })({
      game,
      config,
      onSearchProgress: ({ positionIndex, total, depth, targetDepth }) => {
        events.push([positionIndex, total, depth, targetDepth]);
      },
    });
    const target = config.engine.depth;
    expect(events).toEqual(
      [0, 1, 2, 3].flatMap((i) => [
        [i, 4, 8, target],
        [i, 4, 16, target],
      ]),
    );
  });

  it('does not report search progress for terminal positions (never searched)', async () => {
    const positions = new Set<number>();
    await createAnalyzeGame({ engine: new FakeEngine(scriptedEvaluation), openingBook: book })({
      game: opera,
      config,
      onSearchProgress: ({ positionIndex }) => positions.add(positionIndex),
    });
    expect(positions.has(opera.plies.length)).toBe(false);
    expect(positions.size).toBe(opera.plies.length);
  });

  it('rejects with AbortError and stops searching when the signal aborts', async () => {
    const controller = new AbortController();
    const engine = new FakeEngine((fen) => {
      if (engine.calls.length === 3) controller.abort();
      return scriptedEvaluation(fen);
    });
    const run = createAnalyzeGame({ engine, openingBook: book })({
      game: opera,
      config,
      signal: controller.signal,
    });
    await expect(run).rejects.toMatchObject({ name: 'AbortError' });
    expect(engine.calls).toHaveLength(3);
  });

  it('classifies the Opera Game opening plies as Theory up to 4.dxe5 (full lichess book)', async () => {
    const analysis = await createAnalyzeGame({
      engine: new FakeEngine(scriptedEvaluation),
      openingBook: book,
    })({ game: opera, config });
    const classes = analysis.plies.map((p) => p.result.classification);
    expect(classes.slice(0, OPERA_BOOK_PLIES)).toEqual(
      Array<string>(OPERA_BOOK_PLIES).fill('theory'),
    );
    expect(analysis.plies[OPERA_BOOK_PLIES - 1]?.ply.san).toBe('dxe5');
    expect(classes.slice(OPERA_BOOK_PLIES)).not.toContain('theory');
  });

  it('summary counts per colour sum to the number of plies of that colour', async () => {
    const analysis = await createAnalyzeGame({
      engine: new FakeEngine(scriptedEvaluation),
      openingBook: book,
    })({ game: opera, config });
    for (const color of ['w', 'b'] as const) {
      const counts = analysis.summary[color].counts;
      const total = CLASSIFICATIONS.reduce((sum, c) => sum + counts[c], 0);
      expect(total).toBe(opera.plies.filter((p) => p.color === color).length);
      expect(analysis.summary[color].accuracy).toBe(analysis.accuracy[color]);
    }
  });

  it('whiteWinCurve has plies + 1 entries and ends at 100 for 1-0 by mate', async () => {
    const analysis = await createAnalyzeGame({
      engine: new FakeEngine(scriptedEvaluation),
      openingBook: book,
    })({ game: opera, config });
    expect(analysis.whiteWinCurve).toHaveLength(opera.plies.length + 1);
    expect(analysis.whiteWinCurve.at(-1)).toBe(100);
  });

  it("theoryMode 'score-100': Theory plies show 100 and count toward the aggregate", async () => {
    const analysis = await createAnalyzeGame({
      engine: new FakeEngine(scriptedEvaluation),
      openingBook: book,
    })({ game: opera, config: createAnalysisConfig({ accuracy: { theoryMode: 'score-100' } }) });
    const theory = analysis.plies.slice(0, OPERA_BOOK_PLIES);
    expect(theory.every((p) => p.result.classification === 'theory')).toBe(true);
    expect(theory.map((p) => p.accuracy)).toEqual(Array(OPERA_BOOK_PLIES).fill(100));
    expect(theory.every((p) => p.countsTowardAccuracy)).toBe(true);
  });

  it("theoryMode 'exclude': Theory plies show moveAccuracy(ΔWin%) but are left out of the aggregate", async () => {
    const run = (theoryMode: 'score-100' | 'exclude') =>
      createAnalyzeGame({ engine: new FakeEngine(scriptedEvaluation), openingBook: book })({
        game: opera,
        config: createAnalysisConfig({ accuracy: { theoryMode } }),
      });
    const excluded = await run('exclude');
    const theory = excluded.plies.slice(0, OPERA_BOOK_PLIES);
    expect(theory.map((p) => p.accuracy)).toEqual(
      theory.map((p) => moveAccuracy(p.result.metrics.deltaWin)),
    );
    expect(theory.every((p) => !p.countsTowardAccuracy)).toBe(true);
    expect(excluded.plies.slice(OPERA_BOOK_PLIES).every((p) => p.countsTowardAccuracy)).toBe(true);
    // Same plies, same curve: only the Theory treatment differs between the two runs.
    const counted = await run('score-100');
    expect(excluded.accuracy).not.toEqual(counted.accuracy);
  });
});

/**
 * Domain plausibility (architecture.md §10 rule 3) on REAL engine output:
 * Stockfish 19 lite-single, MultiPV 2, depth 16, recorded by scripts/record-fixture.mjs
 * (metadata in the file) so the test stays deterministic and worker-free.
 */
describe('analyzeGame on recorded Stockfish evaluations (Opera Game)', () => {
  const { meta, evaluations } = readEvaluationFixture('evaluations/opera-game.sf19-lite.d16.json');
  const byFen = new Map(evaluations.map((e) => [e.fen, e]));

  it('the fixture records how it was produced (scripts/record-fixture.mjs)', () => {
    expect(meta).toMatchObject({ flavor: 'lite-single', depth: 16, multiPv: 2, positions: 34 });
    expect(meta.package).toMatch(/^stockfish@19\./);
  });

  const analyse = async () => {
    const game = importPgn(readFixture('games/opera-game.pgn'));
    const openingBook = await loadStaticOpeningBook();
    return createAnalyzeGame({ engine: new FakeEngine(byFen), openingBook })({ game, config });
  };

  it('reads like a chess player would expect: Morphy far more accurate, no White blunder', async () => {
    const analysis = await analyse();
    expect(analysis.accuracy.w).toBeGreaterThan(analysis.accuracy.b);
    expect(analysis.accuracy.w).toBeGreaterThanOrEqual(80);
    expect(analysis.summary.w.counts.blunder).toBe(0);
    expect(analysis.summary.b.counts.blunder + analysis.summary.b.counts.mistake).toBeGreaterThan(
      0,
    );
  });

  it('the mating finish is classified Best (16.Qb8+ keeps the mate, D15; 17.Rd8# mates)', async () => {
    const analysis = await analyse();
    const bySan = (san: string) => analysis.plies.find((p) => p.ply.san === san);
    expect(bySan('Qb8+')?.result).toMatchObject({
      classification: 'best',
      decidedBy: 'mate-edge-cases',
    });
    expect(bySan('Rd8#')?.result.classification).toBe('best');
  });
});
