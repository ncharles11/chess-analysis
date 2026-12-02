import { describe, expect, it } from 'vitest';
import { moveAccuracy } from './moveAccuracy';

describe('moveAccuracy (§3.5 step 12)', () => {
  it.each([
    [0, 100],
    [2, 91.396],
    [5, 79.817],
    [10, 63.583],
    [20, 40.02],
    [50, 8.53],
  ])('ΔWin% %f → %f', (delta, expected) => {
    expect(moveAccuracy(delta)).toBeCloseTo(expected, 2);
  });

  it('is clamped to [0, 100]', () => {
    expect(moveAccuracy(100)).toBe(0);
    expect(moveAccuracy(-5)).toBe(100);
  });

  it('is monotonically decreasing', () => {
    let prev = Infinity;
    for (let d = 0; d <= 100; d += 0.5) {
      const a = moveAccuracy(d);
      expect(a).toBeLessThanOrEqual(prev);
      prev = a;
    }
  });
});
