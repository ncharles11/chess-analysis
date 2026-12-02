import type { ColumnType, Generated, JSONColumnType } from 'kysely';

/** Kysely table types. Must match migrations/ (the integration tests exercise every column). */

type CreatedAt = ColumnType<Date, Date | undefined, never>;

export interface UsersTable {
  id: Generated<string>;
  email: string;
  display_name: string | null;
  password_hash: string;
  created_at: CreatedAt;
}

export interface SessionsTable {
  token_hash: string;
  user_id: string;
  created_at: ColumnType<Date, Date, never>;
  expires_at: Date;
}

export interface AnalyzedGamesTable {
  id: Generated<string>;
  user_id: string;
  schema_version: number;
  pgn: string;
  game: JSONColumnType<Record<string, unknown>, string, never>;
  analysis: JSONColumnType<Record<string, unknown>, string, never>;
  white_name: string;
  black_name: string;
  white_rating: number | null;
  black_rating: number | null;
  result: string;
  opening_eco: string | null;
  opening_name: string | null;
  ply_count: number;
  /** numeric(4,1): pg returns numerics as strings, converted in the repository. */
  accuracy_white: ColumnType<string, number, never>;
  accuracy_black: ColumnType<string, number, never>;
  source: string;
  depth: number;
  created_at: CreatedAt;
}

export interface Database {
  users: UsersTable;
  sessions: SessionsTable;
  analyzed_games: AnalyzedGamesTable;
}
