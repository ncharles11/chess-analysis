import { ConfigError, loadConfig } from './config/env.ts';
import { createDatabase, migrateToLatest } from './infrastructure/db/database.ts';

/** `npm run migrate`: applies pending migrations and prints what ran. */
async function run(): Promise<void> {
  const db = createDatabase(loadConfig().databaseUrl);
  try {
    const { results = [] } = await migrateToLatest(db);
    for (const result of results) console.warn(`${result.status}: ${result.migrationName}`);
    if (results.length === 0) console.warn('Database already up to date');
  } finally {
    await db.destroy();
  }
}

run().catch((error: unknown) => {
  console.error(error instanceof ConfigError ? error.message : error);
  process.exit(1);
});
