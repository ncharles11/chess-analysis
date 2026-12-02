import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { sql, type Kysely } from 'kysely';
import { inject } from 'vitest';
import { compose } from '../src/composition.ts';
import { loadConfig, type ServerConfig } from '../src/config/env.ts';
import { createDatabase, migrateToLatest } from '../src/infrastructure/db/database.ts';
import type { Database } from '../src/infrastructure/db/schema.ts';
import { Argon2PasswordHasher } from '../src/infrastructure/security/Argon2PasswordHasher.ts';

export const APP_ORIGIN = 'http://localhost:8080';
export const EVIL_ORIGIN = 'https://evil.example';

/** Real argon2id, cheaper memory cost so the suite stays fast. */
const TEST_HASHER = new Argon2PasswordHasher({ memoryCost: 1024 });

export function testConfig(overrides: Record<string, string> = {}): ServerConfig {
  return loadConfig({
    NODE_ENV: 'test',
    DATABASE_URL: inject('databaseUrl'),
    ALLOWED_ORIGINS: APP_ORIGIN,
    AUTH_RATE_LIMIT_MAX: '1000',
    ...overrides,
  });
}

export interface TestContext {
  readonly app: FastifyInstance;
  readonly db: Kysely<Database>;
  close(): Promise<void>;
}

let migrated = false;

/** A fresh app over the shared test database, with all tables emptied. */
export async function createTestContext(
  overrides: Record<string, string> = {},
  clock?: () => Date,
): Promise<TestContext> {
  const config = testConfig(overrides);
  const db = createDatabase(config.databaseUrl);
  if (!migrated) {
    await migrateToLatest(db);
    migrated = true;
  }
  await sql`truncate table analyzed_games, sessions, users restart identity cascade`.execute(db);
  const { app } = await compose(config, db, { hasher: TEST_HASHER, ...(clock ? { clock } : {}) });
  await app.ready();
  return {
    app,
    db,
    close: async () => {
      await app.close();
      await db.destroy();
    },
  };
}

/** The `name=value` pair of the session cookie set by a response, for the next request. */
export function sessionCookieFrom(response: LightMyRequestResponse): string {
  const cookie = response.cookies.find((c) => c.name.endsWith('chess_session'));
  if (!cookie) throw new Error('no session cookie in response');
  return `${cookie.name}=${cookie.value}`;
}

export const jsonHeaders = (cookie?: string) => ({
  origin: APP_ORIGIN,
  'content-type': 'application/json',
  ...(cookie ? { cookie } : {}),
});

export async function signUp(
  app: FastifyInstance,
  email = 'ada@example.com',
  password = 'correct horse battery',
): Promise<string> {
  const response = await app.inject({
    method: 'POST',
    url: '/api/auth/signup',
    headers: jsonHeaders(),
    payload: { email, password, displayName: 'Ada' },
  });
  if (response.statusCode !== 201) throw new Error(`signup failed: ${response.body}`);
  return sessionCookieFrom(response);
}

/** A valid save payload; `game` / `analysis` are opaque to the server. */
export function savePayload(overrides: { white?: string; plyCount?: number } = {}) {
  return {
    schemaVersion: 1,
    pgn: '[White "Morphy"]\n[Black "Duke & Count"]\n\n1. e4 e5 1-0',
    metadata: {
      white: overrides.white ?? 'Paul Morphy',
      black: 'Duke Karl / Count Isouard',
      whiteRating: null,
      blackRating: null,
      result: '1-0',
      openingEco: 'C41',
      openingName: 'Philidor Defense',
      plyCount: overrides.plyCount ?? 33,
      accuracyWhite: 91.4,
      accuracyBlack: 47.2,
      source: 'pgn',
      depth: 16,
    },
    game: { id: 'g1', plies: [{ san: 'e4' }] },
    analysis: { gameId: 'g1', plies: [], positions: [] },
  };
}
