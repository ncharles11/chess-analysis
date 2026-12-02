import { describe, expect, it } from 'vitest';
import { materialAdvantage, materialBalance } from './material';

describe('materialBalance', () => {
  it('counts 39 points per side in the initial position', () => {
    expect(materialBalance('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')).toEqual({
      w: 39,
      b: 39,
    });
  });
  it('reports advantage from either side', () => {
    const bal = materialBalance('4k3/8/8/8/8/8/8/R3K3 w - - 0 1');
    expect(materialAdvantage(bal, 'w')).toBe(5);
    expect(materialAdvantage(bal, 'b')).toBe(-5);
  });
});
