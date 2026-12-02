import { describe, expect, it } from 'vitest';
import data from './data/book.json';
import { StaticOpeningBook } from './StaticOpeningBook';

const book = new StaticOpeningBook(data);
const AFTER_E4_E5 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';

describe('StaticOpeningBook', () => {
  it('recognises book positions regardless of move clocks', () => {
    expect(book.isBookPosition(AFTER_E4_E5)).toBe(true);
    expect(book.isBookPosition(AFTER_E4_E5.replace(/0 2$/, '7 30'))).toBe(true);
  });
  it('returns ECO info for named positions', () => {
    expect(book.lookup(AFTER_E4_E5)).toEqual({ eco: 'C20', name: "King's Pawn Game" });
  });
  it('rejects unknown positions', () => {
    expect(book.isBookPosition('8/8/8/8/8/8/8/K6k w - - 0 1')).toBe(false);
  });
});
