import { describe, expect, it } from 'vitest';
import { ConfigError, loadConfig } from './env.ts';

const BASE = { DATABASE_URL: 'postgres://user:s3cret@db:5432/chess' };

describe('loadConfig', () => {
  it('applies secure defaults', () => {
    const config = loadConfig(BASE);
    expect(config).toMatchObject({
      port: 3000,
      cookieSecure: true,
      runMigrations: false,
      trustProxyHops: 0,
      allowedOrigins: ['http://localhost:8080', 'http://localhost:5173'],
      sessionTtlMs: 14 * 24 * 3_600_000,
      authRateLimit: { max: 10, windowMs: 60_000 },
    });
  });

  it('parses flags and origin lists', () => {
    const config = loadConfig({
      ...BASE,
      COOKIE_SECURE: 'false',
      RUN_MIGRATIONS: 'yes',
      ALLOWED_ORIGINS: ' https://chess.example , https://www.chess.example ',
      TRUST_PROXY_HOPS: '1',
    });
    expect(config.cookieSecure).toBe(false);
    expect(config.runMigrations).toBe(true);
    expect(config.allowedOrigins).toEqual(['https://chess.example', 'https://www.chess.example']);
    expect(config.trustProxyHops).toBe(1);
  });

  it('lists invalid variable NAMES only, never their values', () => {
    try {
      loadConfig({
        DATABASE_URL: 'mysql://user:s3cret@db/chess',
        ALLOWED_ORIGINS: 'https://ok.example/path',
        COOKIE_SECURE: 'maybe',
      });
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(ConfigError);
      const message = (error as Error).message;
      expect(message).toContain('DATABASE_URL');
      expect(message).toContain('ALLOWED_ORIGINS');
      expect(message).toContain('COOKIE_SECURE');
      expect(message).not.toContain('s3cret');
    }
  });

  it('requires DATABASE_URL', () => {
    expect(() => loadConfig({})).toThrow(/DATABASE_URL/);
  });
});
