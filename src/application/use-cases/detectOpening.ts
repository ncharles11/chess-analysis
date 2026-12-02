import type { DetectedOpening, GameRecord } from '@/domain';
import type { OpeningBook } from '../ports/OpeningBook';

/** Adapters required by `createDetectOpening`. */
export interface DetectOpeningDeps {
  readonly openingBook: OpeningBook;
}

/**
 * Phase 2 — accurate opening detection (§5 item 2): the ECO code and name of the LAST named
 * book position the game reached while every ply so far was in book. This is the same
 * "until the player leaves book" rule as the Theory category (§3.3 step 1, D11), so the
 * name shown always matches the span of Theory badges. Returns null when the first ply is
 * already out of book (custom FEN starts, unusual first moves) or no position is named.
 */
export const createDetectOpening =
  ({ openingBook }: DetectOpeningDeps) =>
  (game: GameRecord): DetectedOpening | null => {
    let detected: DetectedOpening | null = null;
    for (const ply of game.plies) {
      if (!openingBook.isBookPosition(ply.fenAfter)) break;
      const opening = openingBook.lookup(ply.fenAfter);
      if (opening) detected = { ...opening, ply: ply.index };
    }
    return detected;
  };
