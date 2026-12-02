import type { Classification, NamedRule, TotalRule } from '../types';

/**
 * §3.3 Step 6 — ΔWin% threshold table. TOTAL rule: always decides.
 * Implemented in the scaffold as the reference example of a rule.
 *
 *   0 < Δ < excellent        → excellent
 *   excellent <= Δ < okay    → okay
 *   okay <= Δ < inaccuracy   → inaccuracy
 *   inaccuracy <= Δ < mistake→ mistake
 *   Δ >= mistake             → blunder
 */
export const classifyByWinLoss = (
  deltaWin: number,
  t: {
    winLossExcellent: number;
    winLossOkay: number;
    winLossInaccuracy: number;
    winLossMistake: number;
  },
): Exclude<Classification, 'brilliant' | 'critical' | 'best' | 'theory'> => {
  if (deltaWin < t.winLossExcellent) return 'excellent';
  if (deltaWin < t.winLossOkay) return 'okay';
  if (deltaWin < t.winLossInaccuracy) return 'inaccuracy';
  if (deltaWin < t.winLossMistake) return 'mistake';
  return 'blunder';
};

const apply: TotalRule = ({ metrics, config }) => ({
  classification: classifyByWinLoss(metrics.deltaWin, config.classification),
  reason: 'win-loss-threshold',
});

export const thresholdRule: NamedRule<TotalRule> = { name: 'win-loss-threshold', apply };
