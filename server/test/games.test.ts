import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  createTestContext,
  jsonHeaders,
  savePayload,
  signUp,
  type TestContext,
} from './helpers.ts';

interface Summary {
  id: string;
  white: string;
  createdAt: string;
  accuracyWhite: number;
}

describe('games API', () => {
  let ctx: TestContext;
  let cookie: string;
  beforeEach(async () => {
    ctx = await createTestContext({ MAX_GAMES_PER_USER: '30' });
    cookie = await signUp(ctx.app);
  });
  afterEach(async () => {
    await ctx.close();
  });

  const save = (payload: object, as = cookie) =>
    ctx.app.inject({ method: 'POST', url: '/api/games', headers: jsonHeaders(as), payload });

  it('saves an analysis and returns its summary', async () => {
    const response = await save(savePayload());
    expect(response.statusCode).toBe(201);
    const { game } = response.json<{ game: Summary & Record<string, unknown> }>();
    expect(game).toMatchObject({
      white: 'Paul Morphy',
      result: '1-0',
      openingEco: 'C41',
      accuracyWhite: 91.4,
      accuracyBlack: 47.2,
      plyCount: 33,
      depth: 16,
    });
    expect(game.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(game).not.toHaveProperty('analysis');
  });

  it('fetches the full saved game (PGN + opaque game/analysis JSON round-trip)', async () => {
    const payload = savePayload();
    const { game } = (await save(payload)).json<{ game: Summary }>();
    const response = await ctx.app.inject({
      method: 'GET',
      url: `/api/games/${game.id}`,
      headers: { cookie },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      game: {
        id: game.id,
        schemaVersion: 1,
        pgn: payload.pgn,
        game: payload.game,
        analysis: payload.analysis,
      },
    });
  });

  it('paginates newest first with an opaque cursor and a total', async () => {
    for (let i = 0; i < 5; i++) {
      expect((await save(savePayload({ white: `Player ${i}` }))).statusCode).toBe(201);
    }
    const page = async (cursor?: string) => {
      const url = `/api/games?limit=2${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;
      const response = await ctx.app.inject({ method: 'GET', url, headers: { cookie } });
      expect(response.statusCode).toBe(200);
      return response.json<{ items: Summary[]; nextCursor: string | null; total: number }>();
    };
    const first = await page();
    const second = await page(first.nextCursor!);
    const third = await page(second.nextCursor!);
    expect(first.total).toBe(5);
    expect([...first.items, ...second.items, ...third.items].map((g) => g.white)).toEqual([
      'Player 4',
      'Player 3',
      'Player 2',
      'Player 1',
      'Player 0',
    ]);
    expect(third.nextCursor).toBeNull();
  });

  it('rejects bad pagination input', async () => {
    for (const query of ['limit=0', 'limit=51', 'limit=abc', 'cursor=bm90LWEtY3Vyc29y', 'foo=1']) {
      const response = await ctx.app.inject({
        method: 'GET',
        url: `/api/games?${query}`,
        headers: { cookie },
      });
      expect(response.statusCode, query).toBe(400);
    }
  });

  it('deletes a game, then reports it missing', async () => {
    const { game } = (await save(savePayload())).json<{ game: Summary }>();
    const del = () =>
      ctx.app.inject({
        method: 'DELETE',
        url: `/api/games/${game.id}`,
        headers: { origin: 'http://localhost:8080', cookie },
      });
    expect((await del()).statusCode).toBe(204);
    expect((await del()).statusCode).toBe(404);
  });

  it("never exposes or deletes another user's games", async () => {
    const { game } = (await save(savePayload())).json<{ game: Summary }>();
    const mallory = await signUp(ctx.app, 'mallory@example.com');
    const get = await ctx.app.inject({
      method: 'GET',
      url: `/api/games/${game.id}`,
      headers: { cookie: mallory },
    });
    expect(get.statusCode).toBe(404);
    const del = await ctx.app.inject({
      method: 'DELETE',
      url: `/api/games/${game.id}`,
      headers: { origin: 'http://localhost:8080', cookie: mallory },
    });
    expect(del.statusCode).toBe(404);
    const list = await ctx.app.inject({
      method: 'GET',
      url: '/api/games',
      headers: { cookie: mallory },
    });
    expect(list.json()).toMatchObject({ items: [], total: 0 });
  });

  it('requires a session on every games route', async () => {
    const responses = await Promise.all([
      ctx.app.inject({ method: 'GET', url: '/api/games' }),
      ctx.app.inject({ method: 'GET', url: '/api/games/00000000-0000-0000-0000-000000000000' }),
      save(savePayload(), ''),
    ]);
    expect(responses.map((r) => r.statusCode)).toEqual([401, 401, 401]);
  });

  it('treats non-uuid ids as not found', async () => {
    const response = await ctx.app.inject({
      method: 'GET',
      url: "/api/games/1' or '1'='1",
      headers: { cookie },
    });
    expect(response.statusCode).toBe(404);
  });

  it.each([
    ['unknown schema version', { ...savePayload(), schemaVersion: 2 }],
    ['bad result', { ...savePayload(), metadata: { ...savePayload().metadata, result: '2-0' } }],
    [
      'accuracy out of range',
      { ...savePayload(), metadata: { ...savePayload().metadata, accuracyWhite: 101 } },
    ],
    ['bad ECO', { ...savePayload(), metadata: { ...savePayload().metadata, openingEco: 'Z99' } }],
    ['analysis not an object', { ...savePayload(), analysis: [] }],
    ['extra field', { ...savePayload(), userId: 'someone-else' }],
  ])('validates the save body: %s', async (_label, payload) => {
    const response = await save(payload);
    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ error: { code: 'validation' } });
  });

  it('accepts a large analysis but rejects bodies over the 8 MiB limit', async () => {
    const big = { ...savePayload(), analysis: { blob: 'x'.repeat(2_000_000) } };
    expect((await save(big)).statusCode).toBe(201);
    const tooBig = { ...savePayload(), analysis: { blob: 'x'.repeat(9 * 1024 * 1024) } };
    const response = await save(tooBig);
    expect(response.statusCode).toBe(413);
    expect(response.json()).toMatchObject({ error: { code: 'payload-too-large' } });
  });

  it('enforces the per-user quota', async () => {
    const small = await createTestContext({ MAX_GAMES_PER_USER: '2' });
    try {
      const owner = await signUp(small.app, 'quota@example.com');
      const post = () =>
        small.app.inject({
          method: 'POST',
          url: '/api/games',
          headers: jsonHeaders(owner),
          payload: savePayload(),
        });
      expect((await post()).statusCode).toBe(201);
      expect((await post()).statusCode).toBe(201);
      const third = await post();
      expect(third.statusCode).toBe(409);
      expect(third.json()).toMatchObject({ error: { code: 'quota-exceeded' } });
    } finally {
      await small.close();
    }
  });
});
