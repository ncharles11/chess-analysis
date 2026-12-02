/** Board layout in world units: one square = 1, board centred at the origin, rank 1 at +z. */
export const SQUARE_SIZE = 1;
const HALF_BOARD = 3.5;
export const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;

/** World [x, z] of a square's centre ("e4" → [0.5, 0.5]). Throws on a malformed square. */
export function squareToWorld(square: string): readonly [number, number] {
  const file = FILES.indexOf(square[0] as (typeof FILES)[number]);
  const rank = Number(square[1]);
  if (file < 0 || !Number.isInteger(rank) || rank < 1 || rank > 8 || square.length !== 2) {
    throw new RangeError(`Not a square: ${square}`);
  }
  return [(file - HALF_BOARD) * SQUARE_SIZE, (HALF_BOARD - (rank - 1)) * SQUARE_SIZE];
}

/** True for dark squares (a1 is dark). */
export const isDarkSquare = (file: number, rank: number): boolean => (file + rank) % 2 === 0;
