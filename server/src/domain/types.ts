/** A registered account, as exposed to the HTTP layer (never carries the password hash). */
export interface User {
  readonly id: string;
  /** Normalised (trimmed, lower-case) e-mail address; unique. */
  readonly email: string;
  readonly displayName: string | null;
  readonly createdAt: Date;
}

/** A user row including its credential, only ever read by the auth service. */
export interface UserWithCredential extends User {
  readonly passwordHash: string;
}

/** A server-side session. Only the SHA-256 of the cookie token is stored. */
export interface Session {
  readonly tokenHash: string;
  readonly userId: string;
  readonly createdAt: Date;
  readonly expiresAt: Date;
}

export type GameResult = '1-0' | '0-1' | '1/2-1/2' | '*';
export type GameSourceKind = 'pgn' | 'lichess' | 'chesscom' | 'manual';

/** Searchable / listable metadata of a saved analysis (denormalised from the payload). */
export interface SavedGameMetadata {
  readonly white: string;
  readonly black: string;
  readonly whiteRating: number | null;
  readonly blackRating: number | null;
  readonly result: GameResult;
  readonly openingEco: string | null;
  readonly openingName: string | null;
  readonly plyCount: number;
  readonly accuracyWhite: number;
  readonly accuracyBlack: number;
  readonly source: GameSourceKind;
  /** Engine depth the analysis ran at. */
  readonly depth: number;
}

/** One row of the history list (no PGN, no analysis payload). */
export interface SavedGameSummary extends SavedGameMetadata {
  readonly id: string;
  readonly createdAt: Date;
}

/**
 * A saved analysis. `game` and `analysis` are the client's GameRecord / GameAnalysis JSON:
 * the server stores them opaquely (bounded in size) and never interprets them.
 */
export interface SavedGame extends SavedGameSummary {
  readonly schemaVersion: number;
  readonly pgn: string;
  readonly game: Readonly<Record<string, unknown>>;
  readonly analysis: Readonly<Record<string, unknown>>;
}

export interface NewSavedGame {
  readonly schemaVersion: number;
  readonly pgn: string;
  readonly metadata: SavedGameMetadata;
  readonly game: Readonly<Record<string, unknown>>;
  readonly analysis: Readonly<Record<string, unknown>>;
}

/** Keyset position in the history list (newest first). */
export interface HistoryCursor {
  readonly createdAt: Date;
  readonly id: string;
}

export interface HistoryPage {
  readonly items: readonly SavedGameSummary[];
  /** Opaque cursor of the next page; null on the last page. */
  readonly nextCursor: string | null;
  readonly total: number;
}
