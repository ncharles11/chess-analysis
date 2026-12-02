import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { line } from '@tests/helpers/FakeEngine';
import type { PositionEvaluation } from '../evaluation/types';
import type { GameRecord, PlyRecord } from '../game/types';
import { AnalysisInputError, buildClassificationInputs } from './buildClassificationInputs';

/** Minimal GameRecord from UCI moves (fool's mate by default: ends in checkmate). */
function gameFrom(moves: readonly string[] = ['f2f3', 'e7e5', 'g2g4', 'd8h4']): GameRecord {
  const chess = new Chess();
  const initialFen = chess.fen();
  const plies: PlyRecord[] = moves.map((uci, index) => {
    const fenBefore = chess.fen();
    const legalMovesCount = chess.moves().length;
    const move = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4) });
    return {
      index,
      moveNumber: Math.floor(index / 2) + 1,
      color: move.color,
      san: move.san,
      uci: move.lan,
      fenBefore,
      fenAfter: move.after,
      legalMovesCount,
      clockMs: null,
    };
  });
  const player = { name: 'P', rating: null, title: null };
  return {
    id: 'g',
    source: 'pgn',
    headers: {},
    white: player,
    black: player,
    result: '0-1',
    initialFen,
    plies,
  };
}

const evaluated = (fen: string, lines: PositionEvaluation['lines']): PositionEvaluation => ({
  fen,
  depth: 16,
  lines,
  terminal: null,
});

describe('buildClassificationInputs (§3.1, D2)', () => {
  const game = gameFrom();
  const fens = [game.initialFen, ...game.plies.map((p) => p.fenAfter)];
  const positions: PositionEvaluation[] = [
    evaluated(fens[0]!, [line(1, 'e2e4', 30), line(2, 'd2d4', 25)]),
    evaluated(fens[1]!, [line(1, 'e7e5', 60), line(2, 'd7d5', 55)]),
    evaluated(fens[2]!, [line(1, 'e2e4', -80), line(2, 'g2g4', -400)]),
    evaluated(fens[3]!, [
      { rank: 1, move: 'd8h4', score: { kind: 'mate', moves: 1 }, pv: ['d8h4'], depth: 16 },
    ]),
    { fen: fens[4]!, depth: 0, lines: [], terminal: 'checkmate' },
  ];
  const bookFlags = [true, true, false, true];

  it('maps best1 / best2 from position i in the mover POV', () => {
    const [first, , third] = buildClassificationInputs(game, positions, bookFlags);
    expect(first?.best1).toMatchObject({ move: 'e2e4', eval: { cp: 30 } });
    expect(first?.best2).toMatchObject({ move: 'd2d4', eval: { cp: 25 } });
    expect(third?.best2?.eval.cp).toBe(-400);
  });

  it('eval_after of ply i is the negated best score of position i+1', () => {
    const inputs = buildClassificationInputs(game, positions, bookFlags);
    // Position 1 (Black to move) is +60 for Black → −60 for White who just played f3.
    expect(inputs[0]?.evalAfter.cp).toBe(-60);
    // Position 3: Black mates in 1 → White (who just played g4) is mated in 1.
    expect(inputs[2]?.evalAfter).toMatchObject({ mateAgainst: 1, winPercent: 0 });
    // Terminal checkmate after ...Qh4#: Black (the mover) delivered mate.
    expect(inputs[3]?.evalAfter).toMatchObject({ mateFor: 0, winPercent: 100 });
  });

  it('best2 is null when the engine reported a single line', () => {
    expect(buildClassificationInputs(game, positions, bookFlags)[3]?.best2).toBeNull();
  });

  it('copies ply facts and computes allPreviousInBook from the book flags', () => {
    const inputs = buildClassificationInputs(game, positions, bookFlags);
    expect(inputs.map((i) => [i.ply, i.color, i.movePlayed])).toEqual([
      [0, 'w', 'f2f3'],
      [1, 'b', 'e7e5'],
      [2, 'w', 'g2g4'],
      [3, 'b', 'd8h4'],
    ]);
    expect(inputs.map((i) => i.isBookMove)).toEqual(bookFlags);
    expect(inputs.map((i) => i.allPreviousInBook)).toEqual([true, true, true, false]);
    expect(inputs[0]?.legalMovesCount).toBe(20);
  });

  it('rejects mismatched lengths and positions without lines', () => {
    expect(() => buildClassificationInputs(game, positions.slice(1), bookFlags)).toThrow(
      AnalysisInputError,
    );
    expect(() => buildClassificationInputs(game, positions, [true])).toThrow(AnalysisInputError);
    const missing = positions.map((p, i) => (i === 2 ? { ...p, lines: [] } : p));
    expect(() => buildClassificationInputs(game, missing, bookFlags)).toThrow(/ply 2/);
  });
});
