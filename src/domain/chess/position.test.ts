import { DEFAULT_POSITION } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { applyUciMove, uciLineToSan } from './position';

describe('uciLineToSan', () => {
  it('converts an engine line, capped at maxPlies', () => {
    expect(uciLineToSan(DEFAULT_POSITION, ['e2e4', 'e7e5', 'g1f3', 'b8c6'], 3)).toEqual([
      'e4',
      'e5',
      'Nf3',
    ]);
  });

  it('stops at the first illegal move and keeps promotions', () => {
    expect(uciLineToSan(DEFAULT_POSITION, ['e2e4', 'e2e4', 'e7e5'])).toEqual(['e4']);
    expect(uciLineToSan('7k/P7/8/8/8/8/8/7K w - - 0 1', ['a7a8q'])).toEqual(['a8=Q+']);
  });
});

describe('applyUciMove', () => {
  it('returns the SAN and the resulting FEN, or null when illegal', () => {
    const result = applyUciMove(DEFAULT_POSITION, 'g1f3');
    expect(result?.san).toBe('Nf3');
    expect(result?.fenAfter.startsWith('rnbqkbnr/pppppppp/8/8/8/5N2/')).toBe(true);
    expect(applyUciMove(DEFAULT_POSITION, 'e2e5')).toBeNull();
    expect(applyUciMove(DEFAULT_POSITION, 'zz')).toBeNull();
  });
});
