import { sql, type Kysely } from 'kysely';
import type { FastifyInstance } from 'fastify';
import { AuthService } from './application/AuthService.ts';
import { GameHistoryService } from './application/GameHistoryService.ts';
import type { PasswordHasher } from './application/ports.ts';
import type { ServerConfig } from './config/env.ts';
import { buildApp } from './http/app.ts';
import { PgGameRepository } from './infrastructure/db/repositories/PgGameRepository.ts';
import { PgSessionRepository } from './infrastructure/db/repositories/PgSessionRepository.ts';
import { PgUserRepository } from './infrastructure/db/repositories/PgUserRepository.ts';
import type { Database } from './infrastructure/db/schema.ts';
import { Argon2PasswordHasher } from './infrastructure/security/Argon2PasswordHasher.ts';

export interface Composition {
  readonly app: FastifyInstance;
  readonly auth: AuthService;
}

/** Composition root: the only module that knows the concrete adapters. */
export async function compose(
  config: ServerConfig,
  db: Kysely<Database>,
  overrides: { hasher?: PasswordHasher; clock?: () => Date } = {},
): Promise<Composition> {
  const auth = new AuthService({
    users: new PgUserRepository(db),
    sessions: new PgSessionRepository(db),
    hasher: overrides.hasher ?? new Argon2PasswordHasher(),
    clock: overrides.clock ?? (() => new Date()),
    sessionTtlMs: config.sessionTtlMs,
  });
  const history = new GameHistoryService({
    games: new PgGameRepository(db),
    maxGamesPerUser: config.maxGamesPerUser,
  });
  const app = await buildApp(config, {
    auth,
    history,
    pingDatabase: async () => {
      await sql`select 1`.execute(db);
    },
  });
  return { app, auth };
}
