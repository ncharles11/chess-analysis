import { compose } from './composition.ts';
import { ConfigError, loadConfig } from './config/env.ts';
import { createDatabase, migrateToLatest } from './infrastructure/db/database.ts';

const SESSION_PURGE_INTERVAL_MS = 60 * 60 * 1000;

async function main(): Promise<void> {
  const config = loadConfig();
  const db = createDatabase(config.databaseUrl);
  if (config.runMigrations) await migrateToLatest(db);
  const { app, auth } = await compose(config, db);

  const purge = setInterval(() => {
    auth.purgeExpiredSessions().catch((err: unknown) => {
      app.log.warn({ err }, 'expired-session purge failed');
    });
  }, SESSION_PURGE_INTERVAL_MS);
  purge.unref();

  const shutdown = async (signal: string) => {
    app.log.info({ signal }, 'shutting down');
    clearInterval(purge);
    await app.close();
    await db.destroy();
    process.exit(0);
  };
  process.once('SIGTERM', () => void shutdown('SIGTERM'));
  process.once('SIGINT', () => void shutdown('SIGINT'));

  await app.listen({ host: config.host, port: config.port });
}

main().catch((error: unknown) => {
  // ConfigError lists variable names only, never values (DATABASE_URL holds a password).
  console.error(error instanceof ConfigError ? error.message : error);
  process.exit(1);
});
