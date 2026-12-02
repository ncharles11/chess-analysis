import { Chess } from 'chess.js';
import { PIECE_VALUES } from './material';
import { opposite, type Color, type Fen, type Square } from './types';

const loadBoard = (fen: Fen): Chess => new Chess(fen, { skipValidation: true });

/**
 * Least valuable piece of `side` attacking `square` on the current (mutated) board.
 * The king may only capture when the other side has no attacker left on that
 * square (it can never step into a defended square).
 */
function leastValuableAttacker(board: Chess, square: Square, side: Color): Square | null {
  let best: Square | null = null;
  let bestValue = Infinity;
  let kingSquare: Square | null = null;

  for (const from of board.attackers(square, side)) {
    const piece = board.get(from);
    if (!piece) continue;
    if (piece.type === 'k') {
      kingSquare = from;
      continue;
    }
    const value = PIECE_VALUES[piece.type];
    if (value < bestValue) {
      best = from;
      bestValue = value;
    }
  }

  if (best !== null) return best;
  if (kingSquare !== null && board.attackers(square, opposite(side)).length === 0) {
    return kingSquare;
  }
  return null;
}

/**
 * Static Exchange Evaluation (§3.4 step 8).
 *
 * Simulates the sequence of captures on `square` in position `fen`, always
 * capturing with the least valuable attacker, each side free to stop when
 * continuing would lose material. Returns the material (PIECE_VALUES points)
 * that `defender` — the owner of the piece on `square` — is expected to LOSE.
 * 0 means the piece is adequately defended / not capturable at a profit.
 *
 * Approximations (standard for SEE):
 *  - Pins and checks are ignored.
 *  - X-ray attackers (a slider behind a slider) join in naturally because each
 *    capturer is removed from its origin square before the next lookup.
 *  - The pieces never physically move onto `square`: attacks ONTO a square do
 *    not depend on what stands on it, so tracking the occupant's value suffices.
 */
export function staticExchangeEvaluation(fen: Fen, square: Square, defender: Color): number {
  const board = loadBoard(fen);
  const target = board.get(square);
  if (!target || target.color !== defender) return 0;

  // capturedValues[k] = material won by the k-th capture of the sequence.
  const capturedValues: number[] = [];
  let occupantValue = PIECE_VALUES[target.type];
  let side = opposite(defender);

  for (;;) {
    const from = leastValuableAttacker(board, square, side);
    if (from === null) break;
    const capturer = board.get(from);
    if (!capturer) break;
    capturedValues.push(occupantValue);
    board.remove(from);
    occupantValue = PIECE_VALUES[capturer.type];
    side = opposite(side);
  }

  // Backward induction: each side captures only if it nets a non-negative gain.
  let gainOfNextCapture = 0;
  for (let k = capturedValues.length - 1; k >= 0; k--) {
    gainOfNextCapture = Math.max(0, (capturedValues[k] ?? 0) - gainOfNextCapture);
  }
  return gainOfNextCapture;
}

/** Squares holding pieces of `color` (excluding king) that are attacked by the opponent. */
export function attackedPieces(fen: Fen, color: Color): Square[] {
  const board = loadBoard(fen);
  const enemy = opposite(color);
  const squares: Square[] = [];
  for (const row of board.board()) {
    for (const cell of row) {
      if (cell?.color === color && cell.type !== 'k' && board.isAttacked(cell.square, enemy)) {
        squares.push(cell.square);
      }
    }
  }
  return squares;
}
