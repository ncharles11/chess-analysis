import type { GameResult, GameSource } from '@/domain';

/** Layout version of the saved `game` + `analysis` JSON. Must match the server's literal. */
export const SAVED_GAME_SCHEMA_VERSION = 1;

/** Listable metadata of a saved analysis. */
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
  readonly source: GameSource;
  readonly depth: number;
}

export interface SavedGameSummary extends SavedGameMetadata {
  readonly id: string;
  readonly createdAt: Date;
}

/** What is sent to save an analysis. `game` / `analysis` are the plain JSON of the records. */
export interface SaveGameRequest {
  readonly schemaVersion: typeof SAVED_GAME_SCHEMA_VERSION;
  readonly pgn: string;
  readonly metadata: SavedGameMetadata;
  readonly game: unknown;
  readonly analysis: unknown;
}

/** A saved analysis as returned by the backend. `game` / `analysis` are still untrusted JSON. */
export interface SavedGamePayload extends SavedGameSummary {
  readonly schemaVersion: number;
  readonly pgn: string;
  readonly game: unknown;
  readonly analysis: unknown;
}

export interface HistoryPage {
  readonly items: readonly SavedGameSummary[];
  readonly nextCursor: string | null;
  readonly total: number;
}

/** Driven port (Phase 3): the signed-in user's analysed games. Rejects with `BackendError`. */
export interface GameHistoryRepository {
  save(request: SaveGameRequest): Promise<SavedGameSummary>;
  list(options?: {
    cursor?: string | null;
    limit?: number;
    signal?: AbortSignal;
  }): Promise<HistoryPage>;
  get(id: string, options?: { signal?: AbortSignal }): Promise<SavedGamePayload>;
  remove(id: string): Promise<void>;
}
