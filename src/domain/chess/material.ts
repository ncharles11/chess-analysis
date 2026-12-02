import { Chess } from 'chess.js';
import type { Color, Fen, PieceSymbol } from './types';

/** §3.1 / §3.4 reference material scale. The king is not counted. */
export const PIECE_VALUES: Readonly<Record<PieceSymbol, number>> = Object.freeze({
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
});

/** Material points per colour (kings are not counted). */
export interface MaterialBalance {
  readonly w: number;
  readonly b: number;
}

/** Sums `PIECE_VALUES` of every piece of each colour in the position. */
export function materialBalance(fen: Fen): MaterialBalance {
  const totals = { w: 0, b: 0 };
  for (const row of new Chess(fen).board()) {
    for (const cell of row) {
      if (cell) totals[cell.color] += PIECE_VALUES[cell.type];
    }
  }
  return totals;
}

/** Material advantage of `color` (own material minus opponent's). */
export const materialAdvantage = (balance: MaterialBalance, color: Color): number =>
  color === 'w' ? balance.w - balance.b : balance.b - balance.w;
