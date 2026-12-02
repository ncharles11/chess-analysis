import type { Classification, GameAnalysis } from '@/domain';

/** Categories drawn with a larger dot: the moments a player jumps to (§2.4 "critical moments"). */
export const NOTABLE_CLASSIFICATIONS: ReadonlySet<Classification> = new Set([
  'brilliant',
  'critical',
  'inaccuracy',
  'mistake',
  'blunder',
]);

/** One point of the advantage curve: a POSITION (0 = start), with the move that reached it. */
export interface EvalGraphPoint {
  /** Position index = store cursor. */
  readonly index: number;
  /** White's Win% in this position (0..100). */
  readonly whiteWin: number;
  /** The move that led here ("12. Nxb5", "12… Qe7"); null for the initial position. */
  readonly moveLabel: string | null;
  readonly classification: Classification | null;
}

/** Curve points for the graph: N + 1 positions, each tagged with the classified move leading to it. */
export function buildEvalGraphData(analysis: GameAnalysis): EvalGraphPoint[] {
  return analysis.whiteWinCurve.map((whiteWin, index) => {
    const ply = index === 0 ? undefined : analysis.plies[index - 1];
    return {
      index,
      whiteWin,
      moveLabel: ply
        ? `${ply.ply.moveNumber}${ply.ply.color === 'w' ? '.' : '…'} ${ply.ply.san}`
        : null,
      classification: ply?.result.classification ?? null,
    };
  });
}

/** Recharts reports the active index as a number or a numeric string; anything else is ignored. */
export function toPositionIndex(value: unknown, pointCount: number): number | null {
  const index = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN;
  return Number.isInteger(index) && index >= 0 && index < pointCount ? index : null;
}
