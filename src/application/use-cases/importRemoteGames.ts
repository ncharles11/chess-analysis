import type { GameRecord } from '@/domain';
import {
  GAME_PROVIDER_LABELS,
  GameSourceError,
  type GameProvider,
  type GameSource,
  type ListRecentGamesOptions,
  type RemoteGameSummary,
} from '../ports/GameSource';
import type { PgnParser } from '../ports/PgnParser';

/**
 * Usernames accepted by both providers: 2–30 letters, digits, `_` or `-`, starting with a
 * letter or digit. Checked BEFORE any request, so a typo never leaves the browser and an
 * arbitrary string is never interpolated into a URL path.
 */
export const USERNAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{1,29}$/;

/** Default number of games listed in the picker. */
export const DEFAULT_RECENT_GAMES = 20;

/** Adapters required by `createListRecentGames`. */
export interface ListRecentGamesDeps {
  readonly sources: Readonly<Record<GameProvider, GameSource>>;
}

/** Phase 2 — list a user's recent games on Lichess or Chess.com (§2.1), most recent first. */
export const createListRecentGames =
  ({ sources }: ListRecentGamesDeps) =>
  (
    provider: GameProvider,
    rawUsername: string,
    options: ListRecentGamesOptions = {},
  ): Promise<RemoteGameSummary[]> => {
    const username = rawUsername.trim();
    if (!USERNAME_PATTERN.test(username)) {
      return Promise.reject(
        new GameSourceError(
          provider,
          'invalid-username',
          `"${username}" is not a valid ${GAME_PROVIDER_LABELS[provider]} username`,
        ),
      );
    }
    return sources[provider].listRecentGames(username, {
      ...options,
      max: options.max ?? DEFAULT_RECENT_GAMES,
    });
  };

/** Adapters required by `createImportRemoteGame`. */
export interface ImportRemoteGameDeps {
  readonly pgnParser: PgnParser;
}

/** Phase 2 — turn the picked game into a GameRecord through the same parser as a PGN paste. */
export const createImportRemoteGame =
  ({ pgnParser }: ImportRemoteGameDeps) =>
  (summary: RemoteGameSummary): GameRecord =>
    pgnParser.parse(summary.pgn, summary.provider);
