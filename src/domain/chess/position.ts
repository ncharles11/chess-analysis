import { Chess } from 'chess.js';
import { InvalidPositionError } from '../common/errors';
import type { TerminalState } from '../evaluation/types';
import type { Color, Epd, Fen, UciMove } from './types';

/** First four FEN fields: placement, side to move, castling, en-passant. */
export const toEpd = (fen: Fen): Epd => fen.split(' ').slice(0, 4).join(' ');

/** Number of legal moves in the position (the §3.1 `legal_moves_count`). */
export function legalMovesCount(fen: Fen): number {
  return new Chess(fen).moves().length;
}

/**
 * Converts a UCI move to SAN in the given position.
 * Throws InvalidPositionError if the move is illegal.
 */
export function uciToSan(fen: Fen, uci: UciMove): string {
  const chess = new Chess(fen);
  try {
    return chess.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      ...(uci.length > 4 ? { promotion: uci.slice(4, 5) } : {}),
    }).san;
  } catch {
    throw new InvalidPositionError(`Illegal move ${uci} in ${fen}`);
  }
}

/** Side to move, read from the second FEN field. */
export const sideToMove = (fen: Fen): Color => (fen.split(' ')[1] === 'b' ? 'b' : 'w');

/**
 * Game-over state of a position that needs NO engine search.
 *
 * Only positions without a legal move (checkmate, stalemate) are terminal here.
 * Insufficient material / 50-move positions are deliberately searched like any
 * other: a PGN may legally continue past them (the 50-move rule needs a claim),
 * and the next ply would then lack eval_1. The engine scores them ~0.00 anyway.
 */
export function terminalState(fen: Fen): Extract<TerminalState, 'checkmate' | 'stalemate'> | null {
  const chess = new Chess(fen);
  if (chess.isCheckmate()) return 'checkmate';
  if (chess.isStalemate()) return 'stalemate';
  return null;
}

/** Compares two UCI moves; Stockfish may report castling as e1g1 while chess.js lan agrees. */
export const sameUciMove = (a: UciMove, b: UciMove): boolean => a.toLowerCase() === b.toLowerCase();

/**
 * SAN of a principal variation played from `fen`, stopping at the first illegal move (a PV
 * from a stale search) or after `maxPlies`. Used for hints and LLM prompts.
 */
export function uciLineToSan(fen: Fen, line: readonly UciMove[], maxPlies = line.length): string[] {
  const chess = new Chess(fen);
  const sans: string[] = [];
  for (const uci of line.slice(0, maxPlies)) {
    try {
      sans.push(
        chess.move({
          from: uci.slice(0, 2),
          to: uci.slice(2, 4),
          ...(uci.length > 4 ? { promotion: uci.slice(4, 5) } : {}),
        }).san,
      );
    } catch {
      break;
    }
  }
  return sans;
}

/**
 * Plays a UCI move; returns the SAN and the resulting FEN, or null when the move is illegal.
 */
export function applyUciMove(fen: Fen, uci: UciMove): { san: string; fenAfter: Fen } | null {
  const chess = new Chess(fen);
  try {
    const move = chess.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      ...(uci.length > 4 ? { promotion: uci.slice(4, 5) } : {}),
    });
    return { san: move.san, fenAfter: move.after };
  } catch {
    return null;
  }
}
