import { beforeAll, describe, expect, it } from 'vitest';
import {
  SAVED_GAME_SCHEMA_VERSION,
  buildExplanationPrompt,
  buildMoveFacts,
  buildSaveRequest,
  createAnalyzeGame,
  createEvaluateRetryAttempt,
  createImportPgn,
  describeEval,
  restoreSavedGame,
  SavedGameFormatError,
  type SavedGamePayload,
} from '@/application';
import {
  DEFAULT_ANALYSIS_CONFIG,
  gameToPgn,
  selectRetryItems,
  type Fen,
  type GameAnalysis,
  type GameRecord,
  type PositionEvaluation,
} from '@/domain';
import { loadStaticOpeningBook } from '@/infrastructure/opening/StaticOpeningBook';
import { ChessJsPgnParser } from '@/infrastructure/pgn/ChessJsPgnParser';
import { cp } from '@tests/helpers/factories';
import { FakeEngine, line } from '@tests/helpers/FakeEngine';
import { readEvaluationFixture, readFixture } from '@tests/helpers/fixtures';

/**
 * Phase 3 use cases on the Opera Game with the RECORDED Stockfish evaluations: retry queue,
 * retry judgement, explanation prompt, save payload round-trip.
 */
const importPgn = createImportPgn({ pgnParser: new ChessJsPgnParser() });
let opera: GameRecord;
let analysis: GameAnalysis;

beforeAll(async () => {
  opera = importPgn(readFixture('games/opera-game.pgn'));
  const { evaluations } = readEvaluationFixture('evaluations/opera-game.sf19-lite.d16.json');
  const byFen = new Map<Fen, PositionEvaluation>(evaluations.map((e) => [e.fen, e]));
  const engine = new FakeEngine(byFen);
  analysis = await createAnalyzeGame({ engine, openingBook: await loadStaticOpeningBook() })({
    game: opera,
    config: DEFAULT_ANALYSIS_CONFIG,
  });
});

describe('retry queue', () => {
  it('lists only Mistakes and Blunders of the chosen side, in game order', () => {
    const black = selectRetryItems(analysis, 'b');
    expect(black.length).toBeGreaterThan(0);
    expect(black.every((i) => i.color === 'b')).toBe(true);
    expect(
      black.every((i) => i.classification === 'mistake' || i.classification === 'blunder'),
    ).toBe(true);
    const all = selectRetryItems(analysis, 'both');
    expect(all.map((i) => i.plyIndex)).toEqual(
      [...all.map((i) => i.plyIndex)].sort((a, b) => a - b),
    );
    expect(all.length).toBeGreaterThanOrEqual(black.length);
    const first = black[0]!;
    expect(first.bestMoveUci).toBe(analysis.plies[first.plyIndex]!.input.best1.move);
    expect(first.bestPv[0]).toBe(first.bestMoveUci);
  });
});

describe('retry attempt evaluation', () => {
  const item = () => selectRetryItems(analysis, 'b')[0]!;
  const plyOf = (index: number) => analysis.plies[index]!;

  it('accepts the engine move without a search', async () => {
    const engine = new FakeEngine(() => {
      throw new Error('no search expected');
    });
    const evaluate = createEvaluateRetryAttempt({ engine: () => Promise.resolve(engine) });
    const target = item();
    const outcome = await evaluate({
      ply: plyOf(target.plyIndex),
      uci: target.bestMoveUci,
      config: analysis.config,
    });
    expect(outcome).toMatchObject({ accepted: true, san: target.bestMoveSan });
    expect(outcome!.result.classification).toBe('best');
    expect(engine.calls).toEqual([]);
  });

  it('searches another move and judges it with the §3.3 pipeline', async () => {
    const target = item();
    const ply = plyOf(target.plyIndex);
    const best = ply.input.best1.eval;
    // The engine says the replay (the move originally played) loses 30 points of Win%.
    const replay = new FakeEngine((fen) => ({
      fen,
      depth: 16,
      lines: [line(1, 'a2a3', -(best.cp - 400))],
      terminal: null,
    }));
    const evaluate = createEvaluateRetryAttempt({ engine: () => Promise.resolve(replay) });
    const outcome = await evaluate({ ply, uci: target.playedUci, config: analysis.config });
    expect(replay.calls).toHaveLength(1);
    expect(outcome!.accepted).toBe(false);
    expect(outcome!.result.metrics.deltaWin).toBeGreaterThan(2);

    // A non-engine move that keeps the evaluation (ΔWin% < 2) passes as Excellent or better.
    const close = new FakeEngine((fen) => ({
      fen,
      depth: 16,
      lines: [line(1, 'a2a3', -(best.cp - 5))],
      terminal: null,
    }));
    const lenient = createEvaluateRetryAttempt({ engine: () => Promise.resolve(close) });
    const kept = await lenient({ ply, uci: target.playedUci, config: analysis.config });
    expect(kept!.accepted).toBe(true);
  });

  it('returns null for an illegal move', async () => {
    const target = item();
    const evaluate = createEvaluateRetryAttempt({
      engine: () => Promise.reject(new Error('unused')),
    });
    expect(
      await evaluate({ ply: plyOf(target.plyIndex), uci: 'a1a8', config: analysis.config }),
    ).toBeNull();
  });
});

describe('explanation prompt', () => {
  it('states the engine facts of the move, without free text from the PGN', () => {
    // The Opera Game's worst moves are Black's Mistakes / Blunders.
    const blunder = analysis.plies[selectRetryItems(analysis, 'b')[0]!.plyIndex]!;
    const facts = buildMoveFacts(blunder, analysis.positions[blunder.ply.index]);
    const prompt = buildExplanationPrompt(facts);
    expect(prompt.system).toMatch(/chess coach/);
    expect(prompt.user).toContain(blunder.ply.fenBefore);
    expect(prompt.user).toContain(`played ${facts.moveLabel}`);
    expect(prompt.user).toContain(`Engine's best move instead: ${blunder.bestMoveSan}`);
    expect(prompt.user).toContain(`Classification: ${blunder.result.classification}`);
    expect(prompt.user).toMatch(/win chance [\d.]+%/);
    expect(facts.bestLineSan[0]).toBe(blunder.bestMoveSan);
    expect(facts.bestLineSan.length).toBeLessThanOrEqual(8);
  });

  it('describes evaluations from the mover point of view', () => {
    expect(describeEval(cp(135))).toBe('+1.35 pawns for the mover');
    expect(describeEval(cp(-40))).toBe('-0.40 pawns for the mover');
    expect(describeEval({ cp: 9970, mateFor: 3, mateAgainst: null, winPercent: 100 })).toBe(
      'forced mate in 3 for the mover',
    );
  });
});

describe('saved games', () => {
  const payloadFor = (request: ReturnType<typeof buildSaveRequest>): SavedGamePayload => ({
    ...request.metadata,
    id: '0f8fad5b-d9cb-469f-a165-70867728950e',
    createdAt: new Date(),
    schemaVersion: request.schemaVersion,
    pgn: request.pgn,
    // What the server returns: the JSON round-trip of what was sent.
    game: JSON.parse(JSON.stringify(request.game)) as unknown,
    analysis: JSON.parse(JSON.stringify(request.analysis)) as unknown,
  });

  it('builds the save request and restores it after a JSON round-trip', () => {
    const request = buildSaveRequest(opera, analysis, {
      eco: 'C41',
      name: 'Philidor Defense',
      ply: 4,
    });
    expect(request.schemaVersion).toBe(SAVED_GAME_SCHEMA_VERSION);
    expect(request.metadata).toMatchObject({
      white: opera.white.name,
      plyCount: 33,
      openingEco: 'C41',
      accuracyWhite: analysis.accuracy.w,
      depth: 16,
    });
    const restored = restoreSavedGame(payloadFor(request));
    expect(restored.game.plies).toHaveLength(33);
    expect(restored.analysis.plies[10]!.result.classification).toBe(
      analysis.plies[10]!.result.classification,
    );
  });

  it('regenerates a PGN that re-imports to the same moves', () => {
    const reparsed = importPgn(gameToPgn(opera));
    expect(reparsed.plies.map((p) => p.uci)).toEqual(opera.plies.map((p) => p.uci));
    expect(reparsed.result).toBe(opera.result);
  });

  it('rejects payloads whose analysis does not match the game', () => {
    const request = buildSaveRequest(opera, analysis, null);
    const broken = payloadFor({
      ...request,
      analysis: { ...analysis, plies: analysis.plies.slice(1) },
    });
    expect(() => restoreSavedGame(broken)).toThrow(SavedGameFormatError);
    expect(() => restoreSavedGame({ ...payloadFor(request), schemaVersion: 99 })).toThrow(
      /version 99/,
    );
  });
});

describe('retry queue edge cases', () => {
  it('skips a "blunder" that is the engine move itself (horizon effect)', () => {
    const index = selectRetryItems(analysis, 'b')[0]!.plyIndex;
    const original = analysis.plies[index]!;
    const asBest = {
      ...original,
      result: { ...original.result, metrics: { ...original.result.metrics, isBestMove: true } },
    };
    const patched = {
      ...analysis,
      plies: analysis.plies.map((p, i) => (i === index ? asBest : p)),
    };
    expect(selectRetryItems(patched, 'b').map((i) => i.plyIndex)).not.toContain(index);
  });
});
