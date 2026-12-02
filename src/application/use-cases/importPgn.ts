import type { GameRecord } from '@/domain';
import type { PgnParser } from '../ports/PgnParser';

/** Adapters required by `createImportPgn`. */
export interface ImportPgnDeps {
  readonly pgnParser: PgnParser;
}

/** Phase 1 — parse pasted / uploaded PGN. Multi-game files: first game for now (D10). */
export const createImportPgn =
  ({ pgnParser }: ImportPgnDeps) =>
  (pgnText: string): GameRecord => {
    const games = pgnParser.split(pgnText);
    const first = games[0];
    if (first === undefined) throw new Error('No game found in PGN input');
    return pgnParser.parse(first, 'pgn');
  };
