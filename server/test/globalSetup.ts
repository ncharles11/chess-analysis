import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import type { TestProject } from 'vitest/node';
import pg from 'pg';

/**
 * Provides a throw-away PostgreSQL for the integration tests, in this order:
 *  1. TEST_DATABASE_URL, if set (CI service container, your own instance). Its tables are
 *     dropped and recreated: never point it at a database you care about.
 *  2. Docker: a `postgres:17-alpine` container on a random local port, removed afterwards.
 *  3. Local PostgreSQL binaries (initdb / pg_ctl on PATH): a temporary cluster, deleted after.
 * Fails with instructions when none is available.
 */

declare module 'vitest' {
  export interface ProvidedContext {
    databaseUrl: string;
  }
}

const POSTGRES_IMAGE = 'postgres:17-alpine';
const READY_TIMEOUT_MS = 60_000;
const READY_POLL_MS = 300;
const TEST_PASSWORD = 'test-only-password';

const commandWorks = (command: string, args: string[]): boolean =>
  spawnSync(command, args, { stdio: 'ignore' }).status === 0;

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      server.close(() => {
        if (address && typeof address === 'object') resolve(address.port);
        else reject(new Error('could not allocate a port'));
      });
    });
  });
}

async function waitUntilReady(url: string): Promise<void> {
  const deadline = Date.now() + READY_TIMEOUT_MS;
  let lastError: unknown = null;
  while (Date.now() < deadline) {
    const client = new pg.Client({ connectionString: url });
    try {
      await client.connect();
      await client.query('select 1');
      await client.end();
      return;
    } catch (error) {
      lastError = error;
      await client.end().catch(() => undefined);
      await new Promise((r) => setTimeout(r, READY_POLL_MS));
    }
  }
  throw new Error(`PostgreSQL did not become ready: ${String(lastError)}`);
}

async function startDocker(): Promise<{ url: string; stop: () => void }> {
  const port = await freePort();
  const id = execFileSync(
    'docker',
    [
      'run',
      '--detach',
      '--rm',
      '--env',
      `POSTGRES_PASSWORD=${TEST_PASSWORD}`,
      '--env',
      'POSTGRES_DB=chess_test',
      '--publish',
      `127.0.0.1:${port}:5432`,
      '--tmpfs',
      '/var/lib/postgresql/data',
      POSTGRES_IMAGE,
    ],
    { encoding: 'utf8' },
  ).trim();
  return {
    url: `postgres://postgres:${TEST_PASSWORD}@127.0.0.1:${port}/chess_test`,
    stop: () => {
      spawnSync('docker', ['rm', '--force', id], { stdio: 'ignore' });
    },
  };
}

async function startLocalCluster(): Promise<{ url: string; stop: () => void }> {
  const port = await freePort();
  const dir = mkdtempSync(join(tmpdir(), 'chess-pg-'));
  const data = join(dir, 'data');
  execFileSync('initdb', ['--pgdata', data, '--username', 'postgres', '--auth', 'trust'], {
    stdio: 'ignore',
  });
  execFileSync(
    'pg_ctl',
    [
      '--pgdata',
      data,
      '--log',
      join(dir, 'log'),
      '--options',
      `-p ${port} -k ${dir} -h 127.0.0.1`,
      '--wait',
      'start',
    ],
    { stdio: 'ignore' },
  );
  execFileSync(
    'createdb',
    ['--host', '127.0.0.1', '--port', String(port), '--username', 'postgres', 'chess_test'],
    {
      stdio: 'ignore',
    },
  );
  return {
    url: `postgres://postgres@127.0.0.1:${port}/chess_test`,
    stop: () => {
      spawnSync('pg_ctl', ['--pgdata', data, '--mode', 'immediate', 'stop'], { stdio: 'ignore' });
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

export default async function setup(project: TestProject): Promise<() => void> {
  const fromEnv = process.env['TEST_DATABASE_URL'];
  let database: { url: string; stop: () => void };
  if (fromEnv) {
    database = { url: fromEnv, stop: () => undefined };
  } else if (commandWorks('docker', ['info'])) {
    database = await startDocker();
  } else if (commandWorks('initdb', ['--version']) && commandWorks('pg_ctl', ['--version'])) {
    database = await startLocalCluster();
  } else {
    throw new Error(
      'Backend integration tests need PostgreSQL: start Docker, install PostgreSQL (initdb/pg_ctl on PATH), or set TEST_DATABASE_URL.',
    );
  }
  try {
    await waitUntilReady(database.url);
  } catch (error) {
    database.stop();
    throw error;
  }
  project.provide('databaseUrl', database.url);
  return database.stop;
}
