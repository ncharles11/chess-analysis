import { afterEach, describe, expect, it } from 'vitest';
import {
  APP_ORIGIN,
  EVIL_ORIGIN,
  createTestContext,
  jsonHeaders,
  signUp,
  type TestContext,
} from './helpers.ts';

describe('HTTP hardening', () => {
  let ctx: TestContext | null = null;
  afterEach(async () => {
    await ctx?.close();
    ctx = null;
  });

  it('rejects state-changing requests from a foreign Origin (CSRF)', async () => {
    ctx = await createTestContext();
    const cookie = await signUp(ctx.app);
    const response = await ctx.app.inject({
      method: 'POST',
      url: '/api/auth/logout',
      headers: { origin: EVIL_ORIGIN, cookie },
    });
    expect(response.statusCode).toBe(403);
    expect(response.json()).toMatchObject({ error: { code: 'csrf' } });
    // The session survived.
    const me = await ctx.app.inject({ method: 'GET', url: '/api/auth/me', headers: { cookie } });
    expect(me.statusCode).toBe(200);
  });

  it('rejects cross-site Fetch Metadata when Origin is absent', async () => {
    ctx = await createTestContext();
    const response = await ctx.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      headers: { 'sec-fetch-site': 'cross-site', 'content-type': 'application/json' },
      payload: { email: 'a@b.co', password: 'whatever' },
    });
    expect(response.statusCode).toBe(403);
  });

  it('refuses text/plain bodies (the form-CSRF content type)', async () => {
    ctx = await createTestContext();
    const response = await ctx.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      headers: { origin: APP_ORIGIN, 'content-type': 'text/plain' },
      payload: '{"email":"a@b.co","password":"x"}',
    });
    expect(response.statusCode).toBe(415);
    expect(response.json()).toMatchObject({ error: { code: 'unsupported-media-type' } });
  });

  it('rate-limits the credential endpoints per IP', async () => {
    ctx = await createTestContext({ AUTH_RATE_LIMIT_MAX: '3' });
    const attempt = () =>
      ctx!.app.inject({
        method: 'POST',
        url: '/api/auth/login',
        headers: jsonHeaders(),
        payload: { email: 'nobody@example.com', password: 'guess' },
      });
    const statuses = [];
    for (let i = 0; i < 4; i++) statuses.push((await attempt()).statusCode);
    expect(statuses).toEqual([401, 401, 401, 429]);
    const limited = await attempt();
    expect(limited.json()).toMatchObject({ error: { code: 'rate-limited' } });
    expect(limited.headers['retry-after']).toBeDefined();
  });

  it('answers CORS only for allowed origins', async () => {
    ctx = await createTestContext();
    const preflight = (origin: string) =>
      ctx!.app.inject({
        method: 'OPTIONS',
        url: '/api/games',
        headers: {
          origin,
          'access-control-request-method': 'POST',
          'access-control-request-headers': 'content-type',
        },
      });
    const allowed = await preflight(APP_ORIGIN);
    expect(allowed.headers['access-control-allow-origin']).toBe(APP_ORIGIN);
    expect(allowed.headers['access-control-allow-credentials']).toBe('true');
    const denied = await preflight(EVIL_ORIGIN);
    expect(denied.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('sends security headers and no-store on API responses', async () => {
    ctx = await createTestContext();
    const response = await ctx.app.inject({ method: 'GET', url: '/api/auth/me' });
    expect(response.headers).toMatchObject({
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      'x-frame-options': 'SAMEORIGIN',
    });
    expect(response.headers['content-security-policy']).toContain("default-src 'none'");
  });

  it('uses a plain cookie name without the __Host- prefix when COOKIE_SECURE=false', async () => {
    ctx = await createTestContext({ COOKIE_SECURE: 'false' });
    const response = await ctx.app.inject({
      method: 'POST',
      url: '/api/auth/signup',
      headers: jsonHeaders(),
      payload: { email: 'plain@example.com', password: 'long enough password' },
    });
    expect(response.cookies[0]).toMatchObject({
      name: 'chess_session',
      httpOnly: true,
      sameSite: 'Strict',
    });
    expect(response.cookies[0]?.secure).toBeUndefined();
  });

  it('reports health with a database ping, and JSON 404s for unknown routes', async () => {
    ctx = await createTestContext();
    const health = await ctx.app.inject({ method: 'GET', url: '/api/health' });
    expect(health.json()).toEqual({ status: 'ok' });
    const missing = await ctx.app.inject({ method: 'GET', url: '/api/nope' });
    expect(missing.statusCode).toBe(404);
    expect(missing.json()).toMatchObject({ error: { code: 'not-found' } });
  });

  it('returns a generic 500 without leaking internals', async () => {
    ctx = await createTestContext();
    await ctx.db.destroy(); // every query now fails inside the handler
    const response = await ctx.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      headers: jsonHeaders(),
      payload: { email: 'a@b.co', password: 'whatever' },
    });
    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual({
      error: { code: 'internal', message: 'Internal server error' },
    });
    await ctx.app.close();
    ctx = null;
  });
});
