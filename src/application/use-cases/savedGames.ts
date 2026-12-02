import { gameToPgn, type DetectedOpening, type GameAnalysis, type GameRecord } from '@/domain';
import {
  SAVED_GAME_SCHEMA_VERSION,
  type GameHistoryRepository,
  type SaveGameRequest,
  type SavedGamePayload,
  type SavedGameSummary,
} from '../ports/GameHistoryRepository';

/** The saved payload cannot be turned back into a game + analysis. */
export class SavedGameFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SavedGameFormatError';
  }
}

/** Builds the save request: PGN (regenerated, so manual games work too) + metadata + JSON. */
export function buildSaveRequest(
  game: GameRecord,
  analysis: GameAnalysis,
  opening: DetectedOpening | null,
): SaveGameRequest {
  return {
    schemaVersion: SAVED_GAME_SCHEMA_VERSION,
    pgn: gameToPgn(game),
    metadata: {
      white: game.white.name.trim() || 'White',
      black: game.black.name.trim() || 'Black',
      whiteRating: game.white.rating,
      blackRating: game.black.rating,
      result: game.result,
      openingEco: opening?.eco ?? null,
      openingName: opening?.name ?? null,
      plyCount: game.plies.length,
      accuracyWhite: analysis.accuracy.w,
      accuracyBlack: analysis.accuracy.b,
      source: game.source,
      depth: analysis.config.engine.depth,
    },
    game,
    analysis,
  };
}

export interface SaveAnalysisDeps {
  readonly history: GameHistoryRepository;
}

/** Phase 3: saves the current game and its analysis to the signed-in user's history. */
export const createSaveAnalysis =
  ({ history }: SaveAnalysisDeps) =>
  (
    game: GameRecord,
    analysis: GameAnalysis,
    opening: DetectedOpening | null,
  ): Promise<SavedGameSummary> => {
    if (analysis.gameId !== game.id) {
      return Promise.reject(new SavedGameFormatError('The analysis does not belong to this game'));
    }
    return history.save(buildSaveRequest(game, analysis, opening));
  };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const arrayOf = (value: Record<string, unknown>, key: string): unknown[] => {
  const field = value[key];
  if (!Array.isArray(field)) throw new SavedGameFormatError(`Saved data has no ${key} list`);
  return field;
};

/**
 * Turns a fetched payload back into the records the store expects. The JSON comes from our
 * own server, but it is still checked structurally: a payload from an older client version
 * or a corrupted row fails here with a clear message instead of crashing the board.
 */
export function restoreSavedGame(payload: SavedGamePayload): {
  game: GameRecord;
  analysis: GameAnalysis;
} {
  if (payload.schemaVersion !== SAVED_GAME_SCHEMA_VERSION) {
    throw new SavedGameFormatError(`Unsupported saved-game version ${payload.schemaVersion}`);
  }
  const { game, analysis } = payload;
  if (!isRecord(game) || !isRecord(analysis)) {
    throw new SavedGameFormatError('Saved game is incomplete');
  }
  const plies = arrayOf(game, 'plies');
  const analysedPlies = arrayOf(analysis, 'plies');
  const positions = arrayOf(analysis, 'positions');
  const curve = arrayOf(analysis, 'whiteWinCurve');
  if (
    typeof game['id'] !== 'string' ||
    typeof game['initialFen'] !== 'string' ||
    analysis['gameId'] !== game['id'] ||
    analysedPlies.length !== plies.length ||
    positions.length !== plies.length + 1 ||
    curve.length !== plies.length + 1 ||
    !isRecord(analysis['config']) ||
    !isRecord(analysis['summary'])
  ) {
    throw new SavedGameFormatError('Saved analysis does not match its game');
  }
  // Structure verified above; the records were produced by this app's own serialisation.
  return { game: game as unknown as GameRecord, analysis: analysis as unknown as GameAnalysis };
}
