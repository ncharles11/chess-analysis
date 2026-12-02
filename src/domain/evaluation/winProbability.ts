import type { EngineScore, NormalizedEval, PositionEvaluation, ScorePerspective } from './types';

/** §3.2 logistic coefficient (lichess model). */
export const WIN_PERCENT_COEFFICIENT = 0.00368208;
/** §3.2 mate → centipawn equivalent: ±(MATE_CP_BASE − MATE_CP_STEP·n). */
export const MATE_CP_BASE = 10_000;
export const MATE_CP_STEP = 10;

/** §3.2: Win% = 50 + 50 × (2 / (1 + exp(−0.00368208 × cp)) − 1). */
export function cpToWinPercent(cp: number): number {
  return 50 + 50 * (2 / (1 + Math.exp(-WIN_PERCENT_COEFFICIENT * cp)) - 1);
}

/**
 * Normalises a raw UCI score to the perspective of a given player (§3.2).
 *
 * @param perspective 'player-to-move' when the score was computed in a position
 *   where the player is to move (eval_1 / eval_2), 'opponent-to-move' when it
 *   was computed after the player's move (eval_after) — the score is negated.
 */
export function normalizeScore(score: EngineScore, perspective: ScorePerspective): NormalizedEval {
  const sign = perspective === 'player-to-move' ? 1 : -1;

  if (score.kind === 'cp') {
    const cp = sign * score.value;
    return { cp, mateFor: null, mateAgainst: null, winPercent: cpToWinPercent(cp) };
  }

  // mate: normalise to "who delivers mate, in how many".
  // moves === 0 means the side to move is checkmated.
  const sideToMoveMates = score.moves > 0;
  const playerMates = perspective === 'player-to-move' ? sideToMoveMates : !sideToMoveMates;
  const n = Math.abs(score.moves);

  return playerMates
    ? { cp: MATE_CP_BASE - MATE_CP_STEP * n, mateFor: n, mateAgainst: null, winPercent: 100 }
    : { cp: -(MATE_CP_BASE - MATE_CP_STEP * n), mateFor: null, mateAgainst: n, winPercent: 0 };
}

/** §3.2: ΔWin% = max(0, Win%(eval_1) − Win%(eval_after)). */
export const winPercentLoss = (winBefore: number, winAfter: number): number =>
  Math.max(0, winBefore - winAfter);

/**
 * Score of a terminal or analysed position from the side-to-move POV.
 * Terminal: checkmate → mate 0 (side to move is mated); other terminals → cp 0.
 */
export function bestScoreOf(evaluation: PositionEvaluation): EngineScore {
  if (evaluation.terminal === 'checkmate') return { kind: 'mate', moves: 0 };
  if (evaluation.terminal !== null) return { kind: 'cp', value: 0 };
  const best = evaluation.lines[0];
  if (!best) throw new RangeError(`PositionEvaluation without lines: ${evaluation.fen}`);
  return best.score;
}

/** White-POV Win% of a position (used for the eval bar, eval graph and volatility). */
export function whiteWinPercent(evaluation: PositionEvaluation, sideToMove: 'w' | 'b'): number {
  const n = normalizeScore(bestScoreOf(evaluation), 'player-to-move');
  return sideToMove === 'w' ? n.winPercent : 100 - n.winPercent;
}
