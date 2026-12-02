import { clamp } from '../common/math';

/** §3.5 step 12 coefficients (lichess model). */
export const ACCURACY_A = 103.1668;
export const ACCURACY_K = 0.04354;
export const ACCURACY_B = 3.1669;

/** Accuracy_move = clamp(103.1668 × exp(−0.04354 × ΔWin%) − 3.1669, 0, 100). */
export function moveAccuracy(deltaWin: number): number {
  return clamp(ACCURACY_A * Math.exp(-ACCURACY_K * deltaWin) - ACCURACY_B, 0, 100);
}
