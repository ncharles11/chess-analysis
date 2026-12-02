import { sameUciMove } from '../chess/position';
import { winPercentLoss } from '../evaluation/winProbability';
import type { ClassificationInput, ClassificationMetrics } from './types';

/** Derives the Win% values, ΔWin%, best-move flag and second-move gap of one ply (§3.1). */
export function computeMetrics(input: ClassificationInput): ClassificationMetrics {
  const winBefore = input.best1.eval.winPercent;
  const winAfter = input.evalAfter.winPercent;
  const winSecond = input.best2?.eval.winPercent ?? null;
  return {
    winBefore,
    winAfter,
    winSecond,
    deltaWin: winPercentLoss(winBefore, winAfter),
    isBestMove: sameUciMove(input.movePlayed, input.best1.move),
    secondMoveGap: winSecond === null ? null : winBefore - winSecond,
  };
}
