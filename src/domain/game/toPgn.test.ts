import { describe, expect, it } from 'vitest';
import { createManualGame, playManualMove } from './manualGame';
import { formatClockComment, gameToPgn } from './toPgn';
import type { GameRecord } from './types';

describe('formatClockComment', () => {
  it('formats [%clk] values as H:MM:SS(.t)', () => {
    expect(formatClockComment(3_723_000)).toBe('[%clk 1:02:03]');
    expect(formatClockComment(59_000)).toBe('[%clk 0:00:59]');
    expect(formatClockComment(7_400)).toBe('[%clk 0:00:07.4]');
  });
});

describe('gameToPgn', () => {
  it('writes headers, moves and clock comments', () => {
    const played = [
      ['e2', 'e4'],
      ['e7', 'e5'],
    ].reduce<GameRecord>(
      (g, [from, to], i) => playManualMove(g, i, { from: from!, to: to! })!,
      createManualGame(),
    );
    const game: GameRecord = {
      ...played,
      white: { name: 'Ada', rating: null, title: null },
      black: { name: 'Bob', rating: null, title: null },
      plies: played.plies.map((p, i) => ({ ...p, clockMs: i === 0 ? 179_000 : null })),
    };
    const pgn = gameToPgn(game);
    expect(pgn).toContain('[White "Ada"]');
    expect(pgn).toContain('[Black "Bob"]');
    expect(pgn).toContain('1. e4 {[%clk 0:02:59]} e5 *');
    expect(pgn).not.toContain('[SetUp');
  });
});
