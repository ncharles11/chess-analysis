import type { Fen, UciMove } from '../chess/types';

/**
 * Raw engine score exactly as reported by UCI, i.e. from the point of view of
 * the SIDE TO MOVE in the analysed position.
 *  - cp:   centipawns.
 *  - mate: n > 0 → side to move mates in n; n < 0 → side to move is mated in |n|;
 *          n === 0 → side to move IS checkmated (terminal position).
 */
export type EngineScore =
  | { readonly kind: 'cp'; readonly value: number }
  | { readonly kind: 'mate'; readonly moves: number };

/** One MultiPV line. */
export interface EngineLine {
  /** 1-based MultiPV rank (1 = best). */
  readonly rank: number;
  readonly move: UciMove;
  readonly score: EngineScore;
  readonly pv: readonly UciMove[];
  readonly depth: number;
}

export type TerminalState = 'checkmate' | 'stalemate' | 'insufficient-material' | 'draw';

/** Result of analysing one position with MultiPV >= 2. */
export interface PositionEvaluation {
  readonly fen: Fen;
  readonly depth: number;
  /** Sorted by rank. Length is min(MULTIPV, legal moves). Empty for terminal positions. */
  readonly lines: readonly EngineLine[];
  /** Set when the position is game-over: no engine search is run. */
  readonly terminal: TerminalState | null;
}

/**
 * Evaluation normalised to the perspective of ONE player (§3.2) — always the
 * player who is about to move / just moved in the ply being classified.
 */
export interface NormalizedEval {
  /** Centipawns from the player's POV; mates mapped to ±(10000 - 10·n). */
  readonly cp: number;
  /** n when the player has a forced mate in n (0 = opponent already mated). */
  readonly mateFor: number | null;
  /** n when the opponent has a forced mate in n against the player. */
  readonly mateAgainst: number | null;
  /** Win probability in [0, 100]. */
  readonly winPercent: number;
}

/** Whose POV the raw EngineScore is in relative to the player we normalise for. */
export type ScorePerspective = 'player-to-move' | 'opponent-to-move';
