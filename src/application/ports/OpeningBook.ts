import type { Fen, Opening } from '@/domain';

/** Opening name and ECO code of a named book position. */
export type OpeningInfo = Opening;

/** Driven port: opening theory database, keyed by EPD (position, not move order). */
export interface OpeningBook {
  /** True when the position reached is a known theory position. */
  isBookPosition(fen: Fen): boolean;
  /** ECO + name when the position ends a named line, else null (intermediate book positions). */
  lookup(fen: Fen): OpeningInfo | null;
}
