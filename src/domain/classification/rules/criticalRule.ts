import type { NamedRule } from '../types';

/**
 * §3.3 Step 4 — Critical. All 3 cumulative conditions:
 *  a) isBestMove OR deltaWin <= criticalMaxLoss
 *  b) secondMoveGap !== null AND secondMoveGap >= criticalSecondMoveGap
 *  c) legalMovesCount > 1 AND (
 *       criticalMinWinBefore <= winBefore <= criticalMaxWinBefore
 *       OR (best2.eval.mateAgainst !== null AND best1.eval.mateAgainst === null)  // saving a forced mate (D7)
 *     )
 * → { critical, 'only-move' } ; else null.
 */
export const criticalRule: NamedRule = {
  name: 'critical',
  apply: ({ input, metrics, config }) => {
    const t = config.classification;

    const goodEnough = metrics.isBestMove || metrics.deltaWin <= t.criticalMaxLoss;
    if (!goodEnough) return null;

    const decisiveGap =
      metrics.secondMoveGap !== null && metrics.secondMoveGap >= t.criticalSecondMoveGap;
    if (!decisiveGap) return null;

    const savesForcedMate =
      input.best2 !== null &&
      input.best2.eval.mateAgainst !== null &&
      input.best1.eval.mateAgainst === null;
    const inStakesBand =
      metrics.winBefore >= t.criticalMinWinBefore && metrics.winBefore <= t.criticalMaxWinBefore;
    const realStakes = input.legalMovesCount > 1 && (inStakesBand || savesForcedMate);

    return realStakes ? { classification: 'critical', reason: 'only-move' } : null;
  },
};
