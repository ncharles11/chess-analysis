import type { NamedRule } from '../types';

/**
 * §3.3 Step 5 — Best.
 * isBestMove → { best, 'engine-best' } ; deltaWin <= zeroLossEpsilon (D16) → { best, 'zero-loss' } ; else null.
 */
export const bestRule: NamedRule = {
  name: 'best',
  apply: ({ metrics, config }) => {
    if (metrics.isBestMove) return { classification: 'best', reason: 'engine-best' };
    if (metrics.deltaWin <= config.classification.zeroLossEpsilon) {
      return { classification: 'best', reason: 'zero-loss' };
    }
    return null;
  },
};
