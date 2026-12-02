import { detectSacrifice } from '../sacrifice';
import type { NamedRule } from '../types';

/**
 * §3.3 Step 3 — Brilliant. All 4 cumulative conditions:
 *  a) isBestMove OR deltaWin <= brilliantMaxLoss
 *  b) detectSacrifice(...).isSacrifice (§3.4, see ../sacrifice.ts)
 *  c) winBefore < brilliantMaxWinBefore AND winAfter >= brilliantMinWinAfter
 *  d) legalMovesCount > 1
 * The cheap conditions (a, c, d) are evaluated BEFORE the SEE (b).
 * → { brilliant, 'sacrifice' } ; else null.
 */
export const brilliantRule: NamedRule = {
  name: 'brilliant',
  apply: ({ input, metrics, config }) => {
    const t = config.classification;

    const goodEnough = metrics.isBestMove || metrics.deltaWin <= t.brilliantMaxLoss;
    const nonTrivialContext =
      metrics.winBefore < t.brilliantMaxWinBefore && metrics.winAfter >= t.brilliantMinWinAfter;
    const nonObvious = input.legalMovesCount > 1;
    if (!goodEnough || !nonTrivialContext || !nonObvious) return null;

    const sacrifice = detectSacrifice(
      {
        fenBefore: input.fenBefore,
        fenAfter: input.fenAfter,
        movePlayed: input.movePlayed,
        mover: input.color,
        deltaWin: metrics.deltaWin,
        evalBeforeCp: input.best1.eval.cp,
      },
      t,
    );
    return sacrifice.isSacrifice ? { classification: 'brilliant', reason: 'sacrifice' } : null;
  },
};
