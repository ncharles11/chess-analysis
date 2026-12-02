import { Chess } from 'chess.js';
import { InvalidPositionError } from '../common/errors';
import type { Color, Fen, PieceSymbol, Square, UciMove } from './types';

/** A piece with an identity that survives moves, so a view can animate it between positions. */
export interface TrackedPiece {
  /** Stable for the whole game: assigned from the initial square ("w-n-g1"). */
  readonly id: string;
  readonly color: Color;
  /** Current type: changes on promotion while the id stays the same. */
  readonly type: PieceSymbol;
  readonly square: Square;
}

/** Minimal ply shape needed to replay a game. */
export interface TrackablePly {
  readonly fenBefore: Fen;
  readonly uci: UciMove;
}

/** Rook squares moved by castling, per king destination (standard chess only). */
const CASTLING_ROOK: Readonly<Record<string, readonly [Square, Square]>> = {
  g1: ['h1', 'f1'],
  c1: ['a1', 'd1'],
  g8: ['h8', 'f8'],
  c8: ['a8', 'd8'],
};

function initialPieces(fen: Fen): Map<Square, TrackedPiece> {
  const pieces = new Map<Square, TrackedPiece>();
  for (const row of new Chess(fen).board()) {
    for (const cell of row) {
      if (cell) {
        pieces.set(cell.square, {
          id: `${cell.color}-${cell.type}-${cell.square}`,
          color: cell.color,
          type: cell.type,
          square: cell.square,
        });
      }
    }
  }
  return pieces;
}

const relocate = (
  pieces: Map<Square, TrackedPiece>,
  from: Square,
  to: Square,
  type?: PieceSymbol,
): void => {
  const piece = pieces.get(from);
  if (!piece) return;
  pieces.delete(from);
  pieces.set(to, { ...piece, square: to, type: type ?? piece.type });
};

/**
 * Replays the game and returns one frame per position (plies.length + 1 frames): the pieces
 * on the board with STABLE ids. Captures remove the captured piece (en passant included),
 * castling moves the rook too, promotion changes the type but keeps the pawn's id.
 * Throws InvalidPositionError if a ply is illegal in its `fenBefore`.
 */
export function trackPieces(initialFen: Fen, plies: readonly TrackablePly[]): TrackedPiece[][] {
  const current = initialPieces(initialFen);
  const frames: TrackedPiece[][] = [[...current.values()]];

  for (const ply of plies) {
    let move;
    try {
      move = new Chess(ply.fenBefore).move({
        from: ply.uci.slice(0, 2),
        to: ply.uci.slice(2, 4),
        ...(ply.uci.length > 4 ? { promotion: ply.uci.slice(4, 5) } : {}),
      });
    } catch {
      throw new InvalidPositionError(`Illegal move ${ply.uci} in ${ply.fenBefore}`);
    }
    if (move.isEnPassant()) {
      current.delete(`${move.to[0] ?? ''}${move.from[1] ?? ''}` as Square);
    } else if (move.isCapture()) {
      current.delete(move.to);
    }
    relocate(current, move.from, move.to, move.promotion);
    if (move.isKingsideCastle() || move.isQueensideCastle()) {
      const rook = CASTLING_ROOK[move.to];
      if (rook) relocate(current, rook[0], rook[1]);
    }
    frames.push([...current.values()]);
  }
  return frames;
}
