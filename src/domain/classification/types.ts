import type { Color, Fen, UciMove } from '../chess/types';
import type { AnalysisConfig } from '../config/analysisConfig';
import type { NormalizedEval } from '../evaluation/types';

/** The 9 categories of §2.2, in display order. */
export const CLASSIFICATIONS = [
  'brilliant',
  'critical',
  'best',
  'excellent',
  'okay',
  'inaccuracy',
  'mistake',
  'blunder',
  'theory',
] as const;
export type Classification = (typeof CLASSIFICATIONS)[number];

export interface CandidateMove {
  readonly move: UciMove;
  /** Normalised to the perspective of the player to move in fenBefore. */
  readonly eval: NormalizedEval;
}

/** §3.1 — everything the pipeline needs to classify one ply. Pure data. */
export interface ClassificationInput {
  readonly ply: number;
  readonly color: Color;
  readonly fenBefore: Fen;
  readonly fenAfter: Fen;
  readonly movePlayed: UciMove;
  readonly legalMovesCount: number;
  /** best_move_1 / eval_1. */
  readonly best1: CandidateMove;
  /** best_move_2 / eval_2 — null when only one legal move exists. */
  readonly best2: CandidateMove | null;
  /** eval_after, from the perspective of the player who just moved. */
  readonly evalAfter: NormalizedEval;
  /** Position after the move is in the opening book. */
  readonly isBookMove: boolean;
  /** Every previous ply of the game was classified Theory (§3.3 step 1). */
  readonly allPreviousInBook: boolean;
}

/** Derived numbers, computed once per ply and shared by every rule. */
export interface ClassificationMetrics {
  /** Win%(eval_1). */
  readonly winBefore: number;
  /** Win%(eval_after). */
  readonly winAfter: number;
  /** Win%(eval_2), null when best2 is null. */
  readonly winSecond: number | null;
  /** ΔWin% = max(0, winBefore − winAfter). */
  readonly deltaWin: number;
  /** move_played == best_move_1. */
  readonly isBestMove: boolean;
  /** Win%(eval_1) − Win%(eval_2); null when best2 is null. */
  readonly secondMoveGap: number | null;
}

/** Machine-readable why — feeds debug UI and Phase 3 LLM explanations. */
export type ClassificationReason =
  | 'book-move'
  | 'mate-kept-optimal'
  | 'mate-kept-slower'
  | 'missed-mate'
  | 'missed-mate-capped'
  | 'allowed-mate'
  | 'sacrifice'
  | 'only-move'
  | 'engine-best'
  | 'zero-loss'
  | 'win-loss-threshold';

/** Outcome of a rule: the category chosen and the machine-readable reason. */
export interface ClassificationResult {
  readonly classification: Classification;
  readonly reason: ClassificationReason;
}

/** Everything a rule may read. Rules are pure functions of this context. */
export interface RuleContext {
  readonly input: ClassificationInput;
  readonly metrics: ClassificationMetrics;
  readonly config: AnalysisConfig;
}

/** A pipeline step: returns a result to stop the pipeline, or null to fall through. */
export type PartialRule = (ctx: RuleContext) => ClassificationResult | null;
/** The last step MUST always decide — enforced by the pipeline's tuple type. */
export type TotalRule = (ctx: RuleContext) => ClassificationResult;

/** A pipeline step with a stable name, reported as `decidedBy` in debug output. */
export interface NamedRule<R extends PartialRule | TotalRule = PartialRule> {
  readonly name: string;
  readonly apply: R;
}

/** §3.3: strictly ordered partial rules, terminated by a total rule. */
export type ClassificationPipeline = readonly [...(readonly NamedRule[]), NamedRule<TotalRule>];
