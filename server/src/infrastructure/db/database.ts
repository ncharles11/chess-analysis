import { Kysely, PostgresDialect } from 'kysely';
import { Migrator, type Migration, type MigrationResultSet } from 'kysely/migration';
import pg from 'pg';
import * as initial from './migrations/2026_12_02_001_initial.ts';
import type { Database } from './schema.ts';

/**
 * Migrations are registered statically (not discovered on disk): the same list works from
 * `src/` under tsx/vitest and from `dist/` in the container. Append new ones in order.
 */
const MIGRATIONS: Readonly<Record<string, Migration>> = {
  '2026_12_02_001_initial': initial,
};

const POOL_SIZE = 10;

export function createDatabase(databaseUrl: string): Kysely<Database> {
  const pool = new pg.Pool({ connectionString: databaseUrl, max: POOL_SIZE });
  return new Kysely<Database>({ dialect: new PostgresDialect({ pool }) });
}

/** Applies pending migrations; throws (with the failing migration's error) on failure. */
export async function migrateToLatest(db: Kysely<Database>): Promise<MigrationResultSet> {
  const migrator = new Migrator({
    db,
    provider: { getMigrations: () => Promise.resolve(MIGRATIONS) },
  });
  const resultSet = await migrator.migrateToLatest();
  if (resultSet.error) {
    throw resultSet.error instanceof Error
      ? resultSet.error
      : new Error('Database migration failed', { cause: resultSet.error });
  }
  return resultSet;
}
