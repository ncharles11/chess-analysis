import { describe, expect, it } from 'vitest';
import { readFixture } from '@tests/helpers/fixtures';
import { PgnParseError } from '@/application';
import { ChessJsPgnParser } from './ChessJsPgnParser';

const parser = new ChessJsPgnParser();

describe('ChessJsPgnParser', () => {
  it('parses the Opera Game', () => {
    const game = parser.parse(readFixture('games/opera-game.pgn'));
    expect(game.plies).toHaveLength(33);
    expect(game.white.name).toBe('Paul Morphy');
    expect(game.result).toBe('1-0');
    expect(game.plies[0]).toMatchObject({
      index: 0,
      moveNumber: 1,
      color: 'w',
      san: 'e4',
      uci: 'e2e4',
      legalMovesCount: 20,
    });
    expect(game.plies[32]).toMatchObject({ san: 'Rd8#', color: 'w', moveNumber: 17 });
    // consecutive plies chain correctly
    game.plies.slice(1).forEach((p, i) => {
      expect(p.fenBefore).toBe(game.plies[i]?.fenAfter);
    });
  });

  it('reads [%clk] comments', () => {
    const game = parser.parse('[Event "t"]\n\n1. e4 { [%clk 0:03:00.5] } e5 { [%clk 0:02:59] } *');
    expect(game.plies.map((p) => p.clockMs)).toEqual([180500, 179000]);
  });

  it('splits multi-game files', () => {
    const two = `${readFixture('games/opera-game.pgn')}\n\n[Event "b"]\n\n1. d4 *\n`;
    expect(parser.split(two)).toHaveLength(2);
  });

  it('throws PgnParseError on illegal moves', () => {
    expect(() => parser.parse('1. e4 e4 *')).toThrow(PgnParseError);
  });
});
