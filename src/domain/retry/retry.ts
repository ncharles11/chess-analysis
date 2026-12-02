import type { GameAnalysis, PlyAnalysis } from '../analysis/types';
import type { Color, Fen, UciMove } from '../chess/types';
import { classifyMove, type ClassifiedMove } from '../classification/pipeline';
import type { Classification } from '../classification/types';
import type { AnalysisConfig } from '../config/analysisConfig';
import type { NormalizedEval } from '../evaluation/types';

/**
 * Retry mode (§2.4 "V2"): replay your own Mistakes and Blunders and look for a better move.
 * Pure: the engine search of the attempted move happens in the application layer.
 */

/** The categories offered for a retry. */
export const RETRY_CLASSIFICATIONS: ReadonlySet<Classification> = new Set(['mistake', 'blunder']);

/**
 * An attempt passes when the §3.3 pipeline would have rated it at least Excellent, i.e. the
 * engine move or ΔWin% < WIN_LOSS_EXCELLENT, with the same mate rules as the analysis.
 */
export const RETRY_ACCEPTED: ReadonlySet<Classification> = new Set([
  'brilliant',
  'critical',
  'best',
  'excellent',
]);

/** Whose mistakes to replay: one colour, or both (a game you watched rather than played). */
export type RetryScope = Color | 'both';

/** One position to retry: the position before the mistake, and what the engine preferred. */
export interface RetryItem {
  readonly plyIndex: number;
  readonly color: Color;
  readonly moveNumber: number;
  readonly fenBefore: Fen;
  readonly playedSan: string;
  readonly playedUci: UciMove;
  readonly classification: Classification;
  readonly bestMoveUci: UciMove;
  readonly bestMoveSan: string;
  readonly bestEval: NormalizedEval;
  /** The engine's principal variation from fenBefore (best line). */
  readonly bestPv: readonly UciMove[];
}

const toItem = (analysis: GameAnalysis, ply: PlyAnalysis): RetryItem => ({
  plyIndex: ply.ply.index,
  color: ply.ply.color,
  moveNumber: ply.ply.moveNumber,
  fenBefore: ply.ply.fenBefore,
  playedSan: ply.ply.san,
  playedUci: ply.ply.uci,
  classification: ply.result.classification,
  bestMoveUci: ply.input.best1.move,
  bestMoveSan: ply.bestMoveSan,
  bestEval: ply.input.best1.eval,
  bestPv: analysis.positions[ply.ply.index]?.lines[0]?.pv ?? [ply.input.best1.move],
});

/**
 * Mistakes and Blunders of the chosen side(s), in game order. A ply whose played move IS the
 * engine's best move is skipped: it can be rated a Blunder only through a horizon effect (the
 * search after the move finds a mate the search before it missed), and "find a better move"
 * would have no answer.
 */
export function selectRetryItems(analysis: GameAnalysis, scope: RetryScope): RetryItem[] {
  return analysis.plies
    .filter((ply) => RETRY_CLASSIFICATIONS.has(ply.result.classification))
    .filter((ply) => !ply.result.metrics.isBestMove)
    .filter((ply) => scope === 'both' || ply.ply.color === scope)
    .map((ply) => toItem(analysis, ply));
}

export interface RetryAttempt {
  readonly uci: UciMove;
  readonly fenAfter: Fen;
  /** eval_after of the attempt, from the retrying player's point of view. */
  readonly evalAfter: NormalizedEval;
}

export interface RetryJudgement {
  readonly accepted: boolean;
  /** How the analysis would have classified the attempt. */
  readonly result: ClassifiedMove;
}

/**
 * Judges an attempt with the SAME pipeline as the analysis: best1/best2 come from the
 * original analysis, eval_after from a search of the attempted position (D2 method).
 */
export function judgeRetryAttempt(
  ply: PlyAnalysis,
  attempt: RetryAttempt,
  config: AnalysisConfig,
): RetryJudgement {
  const result = classifyMove(
    {
      ...ply.input,
      fenAfter: attempt.fenAfter,
      movePlayed: attempt.uci,
      evalAfter: attempt.evalAfter,
      // A retry is never a book move: the player is looking for an engine-quality move.
      isBookMove: false,
      allPreviousInBook: false,
    },
    config,
  );
  return { accepted: RETRY_ACCEPTED.has(result.classification), result };
}
