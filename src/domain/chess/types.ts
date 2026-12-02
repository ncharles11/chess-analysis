import type {
  Color as ChessJsColor,
  PieceSymbol as ChessJsPiece,
  Square as ChessJsSquare,
} from 'chess.js';

/** 'w' | 'b' — side to move / side that played a move. */
export type Color = ChessJsColor;
export type PieceSymbol = ChessJsPiece;
export type Square = ChessJsSquare;

/** Full FEN string (6 fields). */
export type Fen = string;
/** First 4 FEN fields — the key used by the opening book (ignores move clocks). */
export type Epd = string;
/** Long algebraic UCI move as spoken by Stockfish: "e2e4", "e7e8q", "e1g1". */
export type UciMove = string;

export const opposite = (c: Color): Color => (c === 'w' ? 'b' : 'w');
