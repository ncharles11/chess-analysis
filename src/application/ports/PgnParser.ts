import type { GameRecord } from '@/domain';

/** Raised when PGN text cannot be parsed. `line` is the 1-based line number when known, otherwise null. */
export class PgnParseError extends Error {
  readonly line: number | null;

  constructor(message: string, line: number | null = null) {
    super(message);
    this.line = line;
    this.name = 'PgnParseError';
  }
}

/** Driven port: turns PGN text into an immutable GameRecord (single game). */
export interface PgnParser {
  /** Parses exactly one game. Throws `PgnParseError` on invalid input. */
  parse(pgn: string, source?: GameRecord['source']): GameRecord;
  /** Splits a multi-game PGN file into individual game strings. */
  split(pgnFile: string): string[];
}
