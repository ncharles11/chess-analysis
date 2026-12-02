import { Chess } from 'chess.js';
import { InvalidPositionError } from '../common/errors';
import { PIECE_VALUES } from '../chess/material';
import { attackedPieces, staticExchangeEvaluation } from '../chess/see';
import type { Color, Fen, Square, UciMove } from '../chess/types';
import type { ClassificationThresholds } from '../config/analysisConfig';

export interface SacrificeInput {
  readonly fenBefore: Fen;
  readonly fenAfter: Fen;
  readonly movePlayed: UciMove;
  readonly mover: Color;
  /** ΔWin% of the move (§3.4 step 9 tactical validation). */
  readonly deltaWin: number;
  /** eval_1 in cp from the mover's POV (§3.4 step 10 decisive-advantage filter). */
  readonly evalBeforeCp: number;
}

export type SacrificeRejection =
  | 'no-exposed-piece'
  | 'loss-below-threshold'
  | 'not-tactically-justified'
  | 'promotion'
  | 'equal-trade'
  | 'already-decisive';

export interface SacrificeAnalysis {
  readonly isSacrifice: boolean;
  /** Net material the mover is expected to lose (SEE − material captured by the move). */
  readonly materialLoss: number;
  /** Mover's pieces left en prise after the move. */
  readonly exposedSquares: readonly Square[];
  readonly rejectedBecause: SacrificeRejection | null;
}

const UCI_PROMOTION_LENGTH = 5;

const rejected = (
  rejectedBecause: SacrificeRejection,
  materialLoss = 0,
  exposedSquares: readonly Square[] = [],
): SacrificeAnalysis => ({ isSacrifice: false, materialLoss, exposedSquares, rejectedBecause });

/** Material captured by `movePlayed` itself (en passant included). */
function capturedValue(fenBefore: Fen, movePlayed: UciMove): number {
  const chess = new Chess(fenBefore);
  try {
    const move = chess.move({
      from: movePlayed.slice(0, 2),
      to: movePlayed.slice(2, 4),
      ...(movePlayed.length >= UCI_PROMOTION_LENGTH ? { promotion: movePlayed.slice(4, 5) } : {}),
    });
    return move.captured ? PIECE_VALUES[move.captured] : 0;
  } catch {
    throw new InvalidPositionError(`Illegal move ${movePlayed} in ${fenBefore}`);
  }
}

/** Mover's non-king, non-pawn pieces attacked after the move (§3.4 step 7, decision D8). */
function exposedPieces(fenAfter: Fen, mover: Color): Square[] {
  const board = new Chess(fenAfter, { skipValidation: true });
  return attackedPieces(fenAfter, mover).filter((square) => board.get(square)?.type !== 'p');
}

/**
 * §3.4 Sacrifice detection sub-algorithm.
 *  10a. Promotion moves are excluded (cheap filter, checked first).
 *  10c. eval_1 > sacrificeMaxAdvantageCp → already decisive.
 *  7.   Exposed pieces: attackedPieces(fenAfter, mover), excluding king and pawns
 *       (decision D8: a lone pawn is worth 1 < brilliantMinMaterialLoss, so it can never qualify).
 *  8.   SEE on each exposed square; materialLoss = max SEE − value captured by
 *       movePlayed itself (D9). materialLoss <= 0 → equal trade (10b);
 *       materialLoss < brilliantMinMaterialLoss → loss below threshold.
 *  9.   Tactical validation: deltaWin <= brilliantMaxLoss.
 */
export function detectSacrifice(
  input: SacrificeInput,
  thresholds: ClassificationThresholds,
): SacrificeAnalysis {
  if (input.movePlayed.length >= UCI_PROMOTION_LENGTH) return rejected('promotion');
  if (input.evalBeforeCp > thresholds.sacrificeMaxAdvantageCp) return rejected('already-decisive');

  const exposedSquares = exposedPieces(input.fenAfter, input.mover);
  if (exposedSquares.length === 0) return rejected('no-exposed-piece');

  // SEE is computed for the mover's pieces with the opponent to move in fenAfter.
  const worstExchange = Math.max(
    ...exposedSquares.map((square) =>
      staticExchangeEvaluation(input.fenAfter, square, input.mover),
    ),
  );
  const materialLoss = worstExchange - capturedValue(input.fenBefore, input.movePlayed);

  if (materialLoss <= 0) return rejected('equal-trade', materialLoss, exposedSquares);
  if (materialLoss < thresholds.brilliantMinMaterialLoss) {
    return rejected('loss-below-threshold', materialLoss, exposedSquares);
  }
  if (input.deltaWin > thresholds.brilliantMaxLoss) {
    return rejected('not-tactically-justified', materialLoss, exposedSquares);
  }
  return { isSacrifice: true, materialLoss, exposedSquares, rejectedBecause: null };
}
