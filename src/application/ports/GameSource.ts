import type { GameResult } from '@/domain';

/** Public providers a game can be imported from by username (§2.1). */
export type GameProvider = 'chesscom' | 'lichess';

/** Display names, used in error messages and the import UI. */
export const GAME_PROVIDER_LABELS: Readonly<Record<GameProvider, string>> = {
  lichess: 'Lichess',
  chesscom: 'Chess.com',
};

/** A game listed by a remote provider, shown in the picker before the user chooses one. */
export interface RemoteGameSummary {
  /** Provider-scoped id (lichess game id, chess.com uuid or URL). */
  readonly id: string;
  readonly provider: GameProvider;
  readonly white: string;
  readonly black: string;
  readonly whiteRating: number | null;
  readonly blackRating: number | null;
  readonly result: GameResult;
  /** End of the game when known, otherwise its start. */
  readonly playedAt: Date;
  /** Human-readable clock, e.g. "3+2", "10+0", "1 day/move", or "—" when unknown. */
  readonly timeControl: string;
  /** Speed / time class as reported by the provider ("blitz", "rapid", …). */
  readonly speed: string;
  /** Public page of the game on the provider's site. */
  readonly url: string;
  /** Raw PGN: both public APIs return it inline; it goes through the same PgnParser as a paste. */
  readonly pgn: string;
}

/**
 * Why a listing failed. The UI maps each code to an actionable message:
 *  - invalid-username: rejected before any request (format check);
 *  - not-found:        the provider has no such user (HTTP 404);
 *  - rate-limited:     HTTP 429; `retryAfterSeconds` says when to retry;
 *  - network:          no response at all (offline, DNS, CORS, blocked by an extension);
 *  - bad-response:     unexpected status or a payload that cannot be read.
 */
export type GameSourceErrorCode =
  'invalid-username' | 'not-found' | 'rate-limited' | 'network' | 'bad-response';

export class GameSourceError extends Error {
  readonly code: GameSourceErrorCode;
  readonly provider: GameProvider;
  /** Seconds to wait before retrying (rate-limited only), else null. */
  readonly retryAfterSeconds: number | null;

  constructor(
    provider: GameProvider,
    code: GameSourceErrorCode,
    message: string,
    retryAfterSeconds: number | null = null,
  ) {
    super(message);
    this.name = 'GameSourceError';
    this.provider = provider;
    this.code = code;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

/** Options of one listing request. */
export interface ListRecentGamesOptions {
  /** Maximum number of games returned (most recent first). */
  readonly max?: number;
  readonly signal?: AbortSignal;
}

/**
 * Driven port (Phase 2): recent games of a user from a public API, most recent first.
 * Implementations reject with `GameSourceError` (or an `AbortError` when the signal aborts)
 * and resolve with `[]` when the user exists but has no importable game.
 */
export interface GameSource {
  readonly provider: GameProvider;
  listRecentGames(username: string, options?: ListRecentGamesOptions): Promise<RemoteGameSummary[]>;
}
