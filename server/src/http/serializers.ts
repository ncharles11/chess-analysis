import type { SavedGame, SavedGameSummary, User } from '../domain/types.ts';

/** JSON shapes of the API (dates as ISO strings). Documented in docs/backend-api.md. */

export const userJson = (user: User) => ({
  id: user.id,
  email: user.email,
  displayName: user.displayName,
  createdAt: user.createdAt.toISOString(),
});

export const summaryJson = (game: SavedGameSummary) => ({
  id: game.id,
  white: game.white,
  black: game.black,
  whiteRating: game.whiteRating,
  blackRating: game.blackRating,
  result: game.result,
  openingEco: game.openingEco,
  openingName: game.openingName,
  plyCount: game.plyCount,
  accuracyWhite: game.accuracyWhite,
  accuracyBlack: game.accuracyBlack,
  source: game.source,
  depth: game.depth,
  createdAt: game.createdAt.toISOString(),
});

export const savedGameJson = (game: SavedGame) => ({
  ...summaryJson(game),
  schemaVersion: game.schemaVersion,
  pgn: game.pgn,
  game: game.game,
  analysis: game.analysis,
});
