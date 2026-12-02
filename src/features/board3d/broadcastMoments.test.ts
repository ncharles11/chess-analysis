import { describe, expect, it } from 'vitest';
import { createManualGame, playManualMove, trackPieces, type GameRecord } from '@/domain';
import {
  capturedAt,
  checkedKingSquare,
  clocksAt,
  dramaticMomentOf,
  formatClock,
  gameEndAt,
  initialClockMs,
  shotOn,
} from './broadcastMoments';

const play = (moves: readonly [string, string][], start = createManualGame()): GameRecord =>
  moves.reduce<GameRecord>((game, [from, to], i) => playManualMove(game, i, { from, to })!, start);

/** 1.f3 e5 2.g4 Qh4# (Fool's mate). */
const FOOLS_MATE: [string, string][] = [
  ['f2', 'f3'],
  ['e7', 'e5'],
  ['g2', 'g4'],
  ['d8', 'h4'],
];

describe('broadcast moments', () => {
  it('finds the piece captured by the last ply', () => {
    const game = play([
      ['e2', 'e4'],
      ['d7', 'd5'],
      ['e4', 'd5'],
    ]);
    const frames = trackPieces(game.initialFen, game.plies);
    expect(capturedAt(frames, 3).map((p) => p.id)).toEqual(['b-p-d7']);
    expect(capturedAt(frames, 2)).toEqual([]);
    expect(capturedAt(frames, 0)).toEqual([]);
  });

  it('topples the mated king on the final position only', () => {
    const game = play(FOOLS_MATE);
    expect(gameEndAt(game, 4)).toEqual({ kind: 'checkmate', loser: 'w' });
    expect(gameEndAt(game, 3)).toBeNull();
  });

  it('treats a decisive result without mate as a resignation', () => {
    const game: GameRecord = { ...play([['e2', 'e4']]), result: '0-1' };
    expect(gameEndAt(game, 1)).toEqual({ kind: 'resignation', loser: 'w' });
    expect(gameEndAt({ ...game, result: '1/2-1/2' }, 1)).toBeNull();
  });

  it('locates the checked king and ranks dramatic moments', () => {
    const mate = play(FOOLS_MATE);
    const fen = mate.plies[3]!.fenAfter;
    expect(checkedKingSquare(fen)).toBe('e1');
    expect(dramaticMomentOf('best', fen)).toBe('checkmate');
    const quiet = mate.plies[0]!.fenAfter;
    expect(checkedKingSquare(quiet)).toBeNull();
    expect(dramaticMomentOf('blunder', quiet)).toBe('blunder');
    expect(dramaticMomentOf('excellent', quiet)).toBeNull();
  });

  it('reads clocks from [%clk] with the TimeControl as the starting value', () => {
    const base = play([
      ['e2', 'e4'],
      ['e7', 'e5'],
      ['g1', 'f3'],
    ]);
    const game: GameRecord = {
      ...base,
      headers: { ...base.headers, TimeControl: '180+2' },
      plies: base.plies.map((p, i) => ({ ...p, clockMs: [179_000, 181_500, null][i] ?? null })),
    };
    expect(clocksAt(game, 0)).toEqual({ w: 180_000, b: 180_000 });
    expect(clocksAt(game, 2)).toEqual({ w: 179_000, b: 181_500 });
    expect(clocksAt(game, 3)).toEqual({ w: 179_000, b: 181_500 });
    expect(initialClockMs('-')).toBeNull();
    expect(initialClockMs('1/259200')).toBeNull();
  });

  it('formats clocks like a broadcast overlay', () => {
    expect(formatClock(3_723_000)).toBe('1:02:03');
    expect(formatClock(245_000)).toBe('4:05');
    expect(formatClock(7_400)).toBe('0:07.4');
    expect(formatClock(-5)).toBe('0:00.0');
  });

  it('frames a shot on the square from the mover side', () => {
    const white = shotOn('e4', 'w', 'brilliant');
    const black = shotOn('e4', 'b', 'brilliant');
    expect(white.target).toEqual([0.5, 0.4, 0.5]);
    expect(white.position[2]).toBeGreaterThan(white.target[2]);
    expect(black.position[2]).toBeLessThan(black.target[2]);
  });
});
