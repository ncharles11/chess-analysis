import { describe, expect, it, vi } from 'vitest';
import { BackendError, SAVED_GAME_SCHEMA_VERSION } from '@/application';
import { ApiClient } from './apiClient';
import { HttpAccountApi } from './HttpAccountApi';
import { HttpGameHistoryRepository } from './HttpGameHistoryRepository';

const USER = {
  id: 'u1',
  email: 'ada@example.com',
  displayName: 'Ada',
  createdAt: '2026-12-02T10:00:00.000Z',
};

function client(respond: (url: string, init?: RequestInit) => Response | Promise<Response>) {
  const fetchFn = vi.fn((url: string, init?: RequestInit) => Promise.resolve(respond(url, init)));
  return { fetchFn, api: new ApiClient('/api/', fetchFn) };
}

describe('HttpAccountApi', () => {
  it('signs in with a same-origin JSON request (cookie handled by the browser)', async () => {
    const { fetchFn, api } = client(() => Response.json({ user: USER }));
    const user = await new HttpAccountApi(api).logIn({ email: 'ada@example.com', password: 'pw' });
    expect(user).toEqual({ id: 'u1', email: 'ada@example.com', displayName: 'Ada' });
    const [url, init] = fetchFn.mock.calls[0]!;
    expect(url).toBe('/api/auth/login');
    expect(init).toMatchObject({ method: 'POST', credentials: 'same-origin' });
    expect(new Headers(init!.headers).get('Content-Type')).toBe('application/json');
  });

  it('reads "not signed in" as null on /me', async () => {
    const { api } = client(() =>
      Response.json({ error: { code: 'unauthorized', message: 'Not signed in' } }, { status: 401 }),
    );
    expect(await new HttpAccountApi(api).currentUser()).toBeNull();
  });

  it('maps server error codes and missing backends', async () => {
    const taken = client(() =>
      Response.json({ error: { code: 'email-taken', message: 'exists' } }, { status: 409 }),
    );
    await expect(
      new HttpAccountApi(taken.api).signUp({ email: 'a@b.co', password: 'long enough pw' }),
    ).rejects.toMatchObject({ code: 'email-taken', status: 409, message: 'exists' });

    // Static hosting: the SPA fallback or a proxy answers instead of the API.
    for (const response of [
      new Response('<html>', { status: 404, headers: { 'Content-Type': 'text/html' } }),
      new Response('Bad Gateway', { status: 502 }),
    ]) {
      const { api } = client(() => response);
      await expect(new HttpAccountApi(api).currentUser()).rejects.toMatchObject({
        code: 'unavailable',
      });
    }
    // An HTML 200 (SPA index.html served for /api/...) is not a valid API answer either.
    const html = client(() => new Response('<html>', { headers: { 'Content-Type': 'text/html' } }));
    await expect(new HttpAccountApi(html.api).currentUser()).rejects.toMatchObject({
      code: 'bad-response',
    });

    const offline = client(() => {
      throw new TypeError('Failed to fetch');
    });
    await expect(new HttpAccountApi(offline.api).logOut()).rejects.toBeInstanceOf(BackendError);
  });
});

describe('HttpGameHistoryRepository', () => {
  const summary = {
    id: 'g1',
    white: 'A',
    black: 'B',
    whiteRating: null,
    blackRating: null,
    result: '1-0',
    openingEco: null,
    openingName: null,
    plyCount: 10,
    accuracyWhite: 80,
    accuracyBlack: 70,
    source: 'pgn',
    depth: 16,
    createdAt: '2026-12-02T10:00:00.000Z',
  };

  it('lists with limit and cursor, converting dates', async () => {
    const { fetchFn, api } = client(() =>
      Response.json({ items: [summary], nextCursor: 'c2', total: 3 }),
    );
    const page = await new HttpGameHistoryRepository(api).list({ limit: 1, cursor: 'c 1' });
    expect(fetchFn.mock.calls[0]![0]).toBe('/api/games?limit=1&cursor=c+1');
    expect(page.items[0]!.createdAt).toEqual(new Date('2026-12-02T10:00:00.000Z'));
    expect(page).toMatchObject({ nextCursor: 'c2', total: 3 });
  });

  it('saves, fetches and deletes', async () => {
    const { fetchFn, api } = client((_url, init) => {
      if (init?.method === 'DELETE') return new Response(null, { status: 204 });
      if (init?.method === 'POST') return Response.json({ game: summary }, { status: 201 });
      return Response.json({
        game: { ...summary, schemaVersion: 1, pgn: '1. e4 *', game: {}, analysis: {} },
      });
    });
    const repo = new HttpGameHistoryRepository(api);
    const saved = await repo.save({
      schemaVersion: SAVED_GAME_SCHEMA_VERSION,
      pgn: '1. e4 *',
      metadata: { ...summary, result: '1-0', source: 'pgn' },
      game: {},
      analysis: {},
    });
    expect(saved.id).toBe('g1');
    expect((await repo.get('g/1')).pgn).toBe('1. e4 *');
    expect(fetchFn.mock.calls[1]![0]).toBe('/api/games/g%2F1');
    await expect(repo.remove('g1')).resolves.toBeUndefined();
  });
});
