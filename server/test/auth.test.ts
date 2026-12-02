import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  createTestContext,
  jsonHeaders,
  sessionCookieFrom,
  signUp,
  type TestContext,
} from './helpers.ts';

describe('auth API', () => {
  let ctx: TestContext;
  beforeEach(async () => {
    ctx = await createTestContext();
  });
  afterEach(async () => {
    await ctx.close();
  });

  it('signs up, sets a hardened session cookie and stores an argon2id hash', async () => {
    const response = await ctx.app.inject({
      method: 'POST',
      url: '/api/auth/signup',
      headers: jsonHeaders(),
      payload: {
        email: '  Ada@Example.COM ',
        password: 'correct horse battery',
        displayName: 'Ada',
      },
    });
    expect(response.statusCode).toBe(201);
    expect(response.json()).toMatchObject({
      user: { email: 'ada@example.com', displayName: 'Ada' },
    });
    const cookie = response.cookies[0]!;
    expect(cookie).toMatchObject({
      name: '__Host-chess_session',
      httpOnly: true,
      secure: true,
      sameSite: 'Strict',
      path: '/',
    });
    expect(cookie.value).toMatch(/^[A-Za-z0-9_-]{43}$/);

    const row = await ctx.db.selectFrom('users').select('password_hash').executeTakeFirstOrThrow();
    expect(row.password_hash.startsWith('$argon2id$')).toBe(true);
    expect(row.password_hash).not.toContain('correct horse');
    // Only the token's SHA-256 is stored.
    const session = await ctx.db
      .selectFrom('sessions')
      .select('token_hash')
      .executeTakeFirstOrThrow();
    expect(session.token_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(session.token_hash).not.toBe(cookie.value);
  });

  it('rejects a duplicate e-mail (case-insensitive) with 409', async () => {
    await signUp(ctx.app, 'ada@example.com');
    const response = await ctx.app.inject({
      method: 'POST',
      url: '/api/auth/signup',
      headers: jsonHeaders(),
      payload: { email: 'ADA@example.com', password: 'another long password' },
    });
    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual({
      error: { code: 'email-taken', message: 'An account with this e-mail already exists' },
    });
  });

  it.each([
    [{ email: 'not-an-email', password: 'long enough password' }, 'email'],
    [{ email: 'a@b.co', password: 'short' }, 'password'],
    [{ email: 'a@b.co', password: 'x'.repeat(129) }, 'password'],
    [{ email: 'a@b.co', password: 'long enough password', admin: true }, ''],
  ])('validates the sign-up body (%o)', async (payload, path) => {
    const response = await ctx.app.inject({
      method: 'POST',
      url: '/api/auth/signup',
      headers: jsonHeaders(),
      payload,
    });
    expect(response.statusCode).toBe(400);
    const body = response.json<{ error: { code: string; issues: { path: string }[] } }>();
    expect(body.error.code).toBe('validation');
    expect(body.error.issues.map((i) => i.path)).toContain(path);
  });

  it('logs in, reports the user on /me, and logs out (session revoked server-side)', async () => {
    await signUp(ctx.app);
    const login = await ctx.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      headers: jsonHeaders(),
      payload: { email: 'ADA@example.com', password: 'correct horse battery' },
    });
    expect(login.statusCode).toBe(200);
    const cookie = sessionCookieFrom(login);

    const me = await ctx.app.inject({ method: 'GET', url: '/api/auth/me', headers: { cookie } });
    expect(me.statusCode).toBe(200);
    expect(me.json()).toMatchObject({ user: { email: 'ada@example.com' } });

    const logout = await ctx.app.inject({
      method: 'POST',
      url: '/api/auth/logout',
      headers: { origin: 'http://localhost:8080', cookie },
    });
    expect(logout.statusCode).toBe(204);
    expect(logout.cookies[0]).toMatchObject({ name: '__Host-chess_session', value: '' });

    // Replaying the old cookie no longer works: the row is gone.
    const after = await ctx.app.inject({ method: 'GET', url: '/api/auth/me', headers: { cookie } });
    expect(after.statusCode).toBe(401);
    expect(after.json()).toMatchObject({ error: { code: 'unauthorized' } });
  });

  it('answers the same 401 for an unknown e-mail and a wrong password', async () => {
    await signUp(ctx.app);
    const attempt = (email: string, password: string) =>
      ctx.app.inject({
        method: 'POST',
        url: '/api/auth/login',
        headers: jsonHeaders(),
        payload: { email, password },
      });
    const wrongPassword = await attempt('ada@example.com', 'not the password');
    const unknownUser = await attempt('nobody@example.com', 'not the password');
    expect(wrongPassword.statusCode).toBe(401);
    expect(unknownUser.statusCode).toBe(401);
    expect(wrongPassword.body).toBe(unknownUser.body);
    expect(wrongPassword.cookies).toHaveLength(0);
  });

  it('issues a new token on every login (no session fixation)', async () => {
    const first = await signUp(ctx.app);
    const login = await ctx.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      headers: jsonHeaders(first),
      payload: { email: 'ada@example.com', password: 'correct horse battery' },
    });
    expect(sessionCookieFrom(login)).not.toBe(first);
  });

  it('ignores malformed and forged cookies', async () => {
    for (const value of ['garbage', 'A'.repeat(43), "'; drop table users; --"]) {
      const me = await ctx.app.inject({
        method: 'GET',
        url: '/api/auth/me',
        headers: { cookie: `__Host-chess_session=${encodeURIComponent(value)}` },
      });
      expect(me.statusCode).toBe(401);
    }
  });
});

describe('session expiry', () => {
  it('expires sessions after the TTL and slides them when past half-life', async () => {
    let now = new Date('2026-12-02T10:00:00Z');
    const ctx = await createTestContext({ SESSION_TTL_HOURS: '10' }, () => now);
    try {
      const cookie = await signUp(ctx.app);
      const me = () => ctx.app.inject({ method: 'GET', url: '/api/auth/me', headers: { cookie } });

      now = new Date('2026-12-02T14:00:00Z'); // 4 h in: more than half left, no renewal
      const early = await me();
      expect(early.statusCode).toBe(200);
      expect(early.cookies).toHaveLength(0);

      now = new Date('2026-12-02T16:00:00Z'); // 6 h in: renewed to 16:00 + 10 h
      const renewed = await me();
      expect(renewed.statusCode).toBe(200);
      expect(renewed.cookies[0]?.expires?.toISOString()).toBe('2026-12-03T02:00:00.000Z');

      now = new Date('2026-12-03T02:00:01Z'); // just past the renewed expiry
      expect((await me()).statusCode).toBe(401);
    } finally {
      await ctx.close();
    }
  });
});
