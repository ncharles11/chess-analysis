import type { ClassificationResult, NamedRule, RuleContext } from '../types';

/** 1. Mate kept (D3): optimal path → Best, slower mate → Excellent. */
function mateKept({ input, metrics }: RuleContext): ClassificationResult | null {
  const mateBefore = input.best1.eval.mateFor;
  const mateAfter = input.evalAfter.mateFor;
  if (mateBefore === null || mateAfter === null) return null;
  const optimal = metrics.isBestMove || mateAfter <= mateBefore - 1;
  return optimal
    ? { classification: 'best', reason: 'mate-kept-optimal' }
    : { classification: 'excellent', reason: 'mate-kept-slower' };
}

/** 2. Missed mate (D4 resolves the spec's unreachable cap). */
function missedMate({ input, metrics, config }: RuleContext): ClassificationResult | null {
  if (input.best1.eval.mateFor === null || input.evalAfter.mateFor !== null) return null;
  const t = config.classification;
  if (metrics.winAfter < t.missedMateBlunderBelow) {
    return { classification: 'blunder', reason: 'missed-mate' };
  }
  if (input.evalAfter.cp >= t.missedMateStillWinningCp) {
    return { classification: 'inaccuracy', reason: 'missed-mate-capped' };
  }
  return { classification: 'mistake', reason: 'missed-mate-capped' };
}

/** 3. Allowed mate (D5): only from a position that was not already lost. */
function allowedMate({ input, metrics, config }: RuleContext): ClassificationResult | null {
  const allowsMate = input.evalAfter.mateAgainst !== null && input.best1.eval.mateAgainst === null;
  return allowsMate && metrics.winBefore > config.classification.allowedMateMinWinBefore
    ? { classification: 'blunder', reason: 'allowed-mate' }
    : null;
}

/**
 * §3.3 Step 2 — Forced mate & edge cases. Sub-checks, in this order
 * (decisions D3–D6 in architecture.md §12 resolve the spec's ambiguities):
 *
 *  1. Mate kept: best1.eval.mateFor !== null AND evalAfter.mateFor !== null
 *       → 'best' ('mate-kept-optimal') when isBestMove OR evalAfter.mateFor <= best1.eval.mateFor − 1
 *       → else 'excellent' ('mate-kept-slower').
 *  2. Missed mate: best1.eval.mateFor !== null AND evalAfter.mateFor === null
 *       → winAfter < missedMateBlunderBelow            → 'blunder'    ('missed-mate')
 *       → evalAfter.cp >= missedMateStillWinningCp      → 'inaccuracy' ('missed-mate-capped')
 *       → otherwise                                     → 'mistake'    ('missed-mate-capped')
 *  3. Allowed mate: evalAfter.mateAgainst !== null AND best1.eval.mateAgainst === null
 *       AND winBefore > allowedMateMinWinBefore         → 'blunder' ('allowed-mate')
 *  4. Decided position (D6): no code needed. If both Win% are > 95 (or both < 5),
 *       ΔWin% < 5 by construction, so thresholds cannot reach Blunder and sub-checks
 *       2–3 cannot fire (they require winAfter < 60 / winBefore > 20 respectively).
 *       Pinned by a property test in pipeline.test.ts instead.
 * Otherwise → null.
 */
export const mateEdgeCaseRule: NamedRule = {
  name: 'mate-edge-cases',
  apply: (ctx) => mateKept(ctx) ?? missedMate(ctx) ?? allowedMate(ctx),
};
