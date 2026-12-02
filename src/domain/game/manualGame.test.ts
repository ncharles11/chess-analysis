import { DEFAULT_POSITION } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { InvalidPositionError } from '../common/errors';
import { createManualGame, isPromotionMove, playManualMove, type BoardMove } from './manualGame';
import type { GameRecord } from './types';

const play = (game: GameRecord, ...moves: BoardMove[]): GameRecord =>
  moves.reduce((g, m) => {
    const next = playManualMove(g, g.plies.length, m);
    if (!next) throw new Error(`illegal ${m.from}${m.to}`);
    return next;
  }, game);

describe('manual game entry (§2.1)', () => {
  it('starts from the standard position by default, with no plies', () => {
    const game = createManualGame();
    expect(game).toMatchObject({
      source: 'manual',
      initialFen: DEFAULT_POSITION,
      plies: [],
      result: '*',
    });
    expect(game.headers).toEqual({ Event: 'Manual entry' });
  });

  it('accepts a custom FEN (normalising whitespace) and records it in the headers', () => {
    const fen = '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1';
    const game = createManualGame(`  ${fen.replaceAll(' ', '   ')} `);
    expect(game.initialFen).toBe(fen);
    expect(game.headers).toMatchObject({ SetUp: '1', FEN: fen });
  });

  it.each([
    ['garbage', 'not a fen'],
    ['no white king', '4k3/8/8/8/8/8/8/8 w - - 0 1'],
    ['side not to move in check', '4k3/8/8/8/8/8/4R3/4K3 w - - 0 1'],
    ['pawn on the back rank', 'P3k3/8/8/8/8/8/8/4K3 w - - 0 1'],
  ])('rejects an invalid FEN (%s)', (_label, fen) => {
    expect(() => createManualGame(fen)).toThrow(InvalidPositionError);
  });

  it('plays legal moves into PlyRecords with SAN, UCI, FENs and legal-move counts', () => {
    const game = play(createManualGame(), { from: 'e2', to: 'e4' }, { from: 'e7', to: 'e5' });
    expect(game.plies.map((p) => [p.index, p.moveNumber, p.color, p.san, p.uci])).toEqual([
      [0, 1, 'w', 'e4', 'e2e4'],
      [1, 1, 'b', 'e5', 'e7e5'],
    ]);
    expect(game.plies[0]).toMatchObject({
      fenBefore: DEFAULT_POSITION,
      legalMovesCount: 20,
      clockMs: null,
    });
    expect(game.plies[1]!.fenBefore).toBe(game.plies[0]!.fenAfter);
  });

  it('refuses an illegal move by returning null', () => {
    expect(playManualMove(createManualGame(), 0, { from: 'e2', to: 'e5' })).toBeNull();
  });

  it('playing at an earlier cursor discards the later plies (new line from there)', () => {
    const game = play(createManualGame(), { from: 'e2', to: 'e4' }, { from: 'e7', to: 'e5' });
    const branched = playManualMove(game, 1, { from: 'c7', to: 'c5' });
    expect(branched?.plies.map((p) => p.san)).toEqual(['e4', 'c5']);
    expect(branched?.id).not.toBe(game.id);
  });

  it('sets the result from the final position (checkmate)', () => {
    const mated = play(
      createManualGame(),
      { from: 'f2', to: 'f3' },
      { from: 'e7', to: 'e5' },
      { from: 'g2', to: 'g4' },
      { from: 'd8', to: 'h4' },
    );
    expect(mated.result).toBe('0-1');
  });

  it('handles promotion with an explicit piece, and detects promotion moves', () => {
    const fen = '8/4P3/8/8/8/8/k7/4K3 w - - 0 1';
    expect(isPromotionMove(fen, 'e7', 'e8')).toBe(true);
    expect(isPromotionMove(fen, 'e1', 'd1')).toBe(false);
    const game = playManualMove(createManualGame(fen), 0, { from: 'e7', to: 'e8', promotion: 'n' });
    expect(game?.plies[0]).toMatchObject({ san: 'e8=N', uci: 'e7e8n' });
  });
});
