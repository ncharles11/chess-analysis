import { AppError } from '../domain/errors.ts';
import type {
  HistoryCursor,
  HistoryPage,
  NewSavedGame,
  SavedGame,
  SavedGameSummary,
} from '../domain/types.ts';
import type { GameRepository } from './ports.ts';

export interface GameHistoryServiceDeps {
  readonly games: GameRepository;
  readonly maxGamesPerUser: number;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Opaque keyset cursor: base64url of `<ISO timestamp>|<uuid>`. */
export function encodeCursor(cursor: HistoryCursor): string {
  return Buffer.from(`${cursor.createdAt.toISOString()}|${cursor.id}`).toString('base64url');
}

/** Rejects with AppError('invalid-cursor') on anything that is not a cursor we produced. */
export function decodeCursor(raw: string): HistoryCursor {
  const decoded = Buffer.from(raw, 'base64url').toString('utf8');
  const [iso, id, ...rest] = decoded.split('|');
  const createdAt = iso === undefined ? new Date(Number.NaN) : new Date(iso);
  if (
    rest.length > 0 ||
    id === undefined ||
    !UUID_PATTERN.test(id) ||
    Number.isNaN(createdAt.getTime())
  ) {
    throw new AppError('invalid-cursor', 'Invalid pagination cursor');
  }
  return { createdAt, id };
}

/** Save / list / fetch / delete a user's analysed games. Every query is scoped by user id. */
export class GameHistoryService {
  private readonly deps: GameHistoryServiceDeps;

  constructor(deps: GameHistoryServiceDeps) {
    this.deps = deps;
  }

  async save(userId: string, game: NewSavedGame): Promise<SavedGameSummary> {
    const count = await this.deps.games.countForUser(userId);
    if (count >= this.deps.maxGamesPerUser) {
      throw new AppError(
        'quota-exceeded',
        `History is full (${this.deps.maxGamesPerUser} games). Delete a game to save a new one.`,
      );
    }
    return this.deps.games.insert(userId, game);
  }

  async list(userId: string, limit: number, cursor: string | null): Promise<HistoryPage> {
    const after = cursor === null ? null : decodeCursor(cursor);
    // One extra row tells whether another page exists without a second query.
    const [rows, total] = await Promise.all([
      this.deps.games.list(userId, limit + 1, after),
      this.deps.games.countForUser(userId),
    ]);
    const items = rows.slice(0, limit);
    const last = items.at(-1);
    const nextCursor =
      rows.length > limit && last ? encodeCursor({ createdAt: last.createdAt, id: last.id }) : null;
    return { items, nextCursor, total };
  }

  async get(userId: string, id: string): Promise<SavedGame> {
    const game = UUID_PATTERN.test(id) ? await this.deps.games.get(userId, id) : null;
    // Another user's game is reported exactly like a missing one: ids are not an oracle.
    if (!game) throw new AppError('not-found', 'Saved game not found');
    return game;
  }

  async delete(userId: string, id: string): Promise<void> {
    const deleted = UUID_PATTERN.test(id) && (await this.deps.games.delete(userId, id));
    if (!deleted) throw new AppError('not-found', 'Saved game not found');
  }
}
