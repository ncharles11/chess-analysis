import type { Kysely, Selectable } from 'kysely';
import type { GameRepository } from '../../../application/ports.ts';
import type {
  GameResult,
  GameSourceKind,
  HistoryCursor,
  NewSavedGame,
  SavedGame,
  SavedGameSummary,
} from '../../../domain/types.ts';
import type { AnalyzedGamesTable, Database } from '../schema.ts';

const SUMMARY_COLUMNS = [
  'id',
  'white_name',
  'black_name',
  'white_rating',
  'black_rating',
  'result',
  'opening_eco',
  'opening_name',
  'ply_count',
  'accuracy_white',
  'accuracy_black',
  'source',
  'depth',
  'created_at',
] as const;

type SummaryRow = Pick<Selectable<AnalyzedGamesTable>, (typeof SUMMARY_COLUMNS)[number]>;

/** Values are constrained on write (zod + CHECK constraints), so the narrowing casts are safe. */
const toSummary = (row: SummaryRow): SavedGameSummary => ({
  id: row.id,
  white: row.white_name,
  black: row.black_name,
  whiteRating: row.white_rating,
  blackRating: row.black_rating,
  result: row.result as GameResult,
  openingEco: row.opening_eco,
  openingName: row.opening_name,
  plyCount: row.ply_count,
  accuracyWhite: Number(row.accuracy_white),
  accuracyBlack: Number(row.accuracy_black),
  source: row.source as GameSourceKind,
  depth: row.depth,
  createdAt: row.created_at,
});

export class PgGameRepository implements GameRepository {
  private readonly db: Kysely<Database>;

  constructor(db: Kysely<Database>) {
    this.db = db;
  }

  async countForUser(userId: string): Promise<number> {
    const row = await this.db
      .selectFrom('analyzed_games')
      .select((eb) => eb.fn.countAll<string>().as('count'))
      .where('user_id', '=', userId)
      .executeTakeFirstOrThrow();
    return Number(row.count);
  }

  async insert(userId: string, game: NewSavedGame): Promise<SavedGameSummary> {
    const { metadata: m } = game;
    const row = await this.db
      .insertInto('analyzed_games')
      .values({
        user_id: userId,
        schema_version: game.schemaVersion,
        pgn: game.pgn,
        game: JSON.stringify(game.game),
        analysis: JSON.stringify(game.analysis),
        white_name: m.white,
        black_name: m.black,
        white_rating: m.whiteRating,
        black_rating: m.blackRating,
        result: m.result,
        opening_eco: m.openingEco,
        opening_name: m.openingName,
        ply_count: m.plyCount,
        accuracy_white: m.accuracyWhite,
        accuracy_black: m.accuracyBlack,
        source: m.source,
        depth: m.depth,
      })
      .returning(SUMMARY_COLUMNS)
      .executeTakeFirstOrThrow();
    return toSummary(row);
  }

  async list(
    userId: string,
    limit: number,
    after: HistoryCursor | null,
  ): Promise<SavedGameSummary[]> {
    let query = this.db
      .selectFrom('analyzed_games')
      .select(SUMMARY_COLUMNS)
      .where('user_id', '=', userId)
      .orderBy('created_at', 'desc')
      .orderBy('id', 'desc')
      .limit(limit);
    if (after) {
      query = query.where((eb) =>
        eb(eb.refTuple('created_at', 'id'), '<', eb.tuple(after.createdAt, after.id)),
      );
    }
    return (await query.execute()).map(toSummary);
  }

  async get(userId: string, id: string): Promise<SavedGame | null> {
    const row = await this.db
      .selectFrom('analyzed_games')
      .select([...SUMMARY_COLUMNS, 'schema_version', 'pgn', 'game', 'analysis'])
      .where('user_id', '=', userId)
      .where('id', '=', id)
      .executeTakeFirst();
    if (!row) return null;
    return {
      ...toSummary(row),
      schemaVersion: row.schema_version,
      pgn: row.pgn,
      game: row.game,
      analysis: row.analysis,
    };
  }

  async delete(userId: string, id: string): Promise<boolean> {
    const result = await this.db
      .deleteFrom('analyzed_games')
      .where('user_id', '=', userId)
      .where('id', '=', id)
      .executeTakeFirst();
    return result.numDeletedRows > 0n;
  }
}
