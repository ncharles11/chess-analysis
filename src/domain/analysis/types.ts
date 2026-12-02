import type { GameAccuracy } from '../accuracy/gameAccuracy';
import type { ClassifiedMove } from '../classification/pipeline';
import type { Classification, ClassificationInput } from '../classification/types';
import type { AnalysisConfig } from '../config/analysisConfig';
import type { PositionEvaluation } from '../evaluation/types';
import type { PlyRecord } from '../game/types';

/** Everything the UI shows for one half-move. */
export interface PlyAnalysis {
  readonly ply: PlyRecord;
  readonly input: ClassificationInput;
  readonly result: ClassifiedMove;
  /**
   * Per-move accuracy shown in the UI (§3.5 step 12), from `plyAccuracy()`: 100 for Theory
   * under 'score-100', otherwise moveAccuracy(ΔWin%).
   */
  readonly accuracy: number;
  /** False when this ply is excluded from the game accuracy (Theory with theoryMode 'exclude'). */
  readonly countsTowardAccuracy: boolean;
  /** SAN of best_move_1 in fenBefore, for arrows / move list hints. */
  readonly bestMoveSan: string;
}

/** Number of plies per category. Every category is present, including those with a count of 0. */
export type ClassificationCounts = Readonly<Record<Classification, number>>;

/** One player's accuracy and category counts, as shown in the summary table. */
export interface PlayerSummary {
  readonly accuracy: number;
  readonly counts: ClassificationCounts;
}

/** The complete, immutable result of analysing one game. */
export interface GameAnalysis {
  readonly gameId: string;
  readonly config: AnalysisConfig;
  /** positions.length === plies.length + 1. */
  readonly positions: readonly PositionEvaluation[];
  readonly plies: readonly PlyAnalysis[];
  /** White-POV Win% per position (eval bar, graph, volatility). */
  readonly whiteWinCurve: readonly number[];
  readonly accuracy: GameAccuracy;
  readonly summary: Readonly<{ w: PlayerSummary; b: PlayerSummary }>;
}
