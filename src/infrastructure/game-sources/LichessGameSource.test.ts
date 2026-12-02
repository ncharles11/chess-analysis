import { describe, expect, it } from 'vitest';
import { GameSourceError } from '@/application';
import { LICHESS_MAX_GAMES, LichessGameSource } from './LichessGameSource';
import { json, scriptedFetch } from '@tests/helpers/scriptedFetch';

const BASE = 'https://lichess.org';
const PGN =
  '[Event "Rated blitz game"]\n[Result "1-0"]\n\n1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0';

/** Shape of a lichess NDJSON game with pgnInJson=true (trimmed to the fields we read). */
const lichessGame = (overrides: Record<string, unknown> = {}) => ({
  id: 'q7ZvsdUF',
  rated: true,
  variant: 'standard',
  speed: 'blitz',
  createdAt: 1_700_000_000_000,
  lastMoveAt: 1_700_000_300_000,
  status: 'mate',
  players: {
    white: { user: { name: 'Alice', id: 'alice' }, rating: 1850 },
    black: { user: { name: 'Bob', id: 'bob' }, rating: 1790 },
  },
  winner: 'white',
  moves: 'e4 e5 Qh5 Nc6 Bc4 Nf6 Qxf7#',
  pgn: PGN,
  clock: { initial: 180, increment: 2, totalTime: 260 },
  ...overrides,
});

const ndjson = (...games: unknown[]) =>
  new Response(games.map((g) => JSON.stringify(g)).join('\n') + '\n', {
    headers: { 'Content-Type': 'application/x-ndjson' },
  });

describe('LichessGameSource', () => {
  it('requests NDJSON with PGN, without credentials, referrer or identifying headers', async () => {
    const { fetchFn, requests } = scriptedFetch({ [`${BASE}/api/games/user/`]: ndjson() });
    await new LichessGameSource(BASE, fetchFn).listRecentGames('Alice', { max: 5 });

    expect(requests).toHaveLength(1);
    const { url, init } = requests[0]!;
    const parsed = new URL(url);
    expect(parsed.pathname).toBe('/api/games/user/Alice');
    expect(Object.fromEntries(parsed.searchParams)).toMatchObject({
      max: '5',
      pgnInJson: 'true',
      clocks: 'true',
      opening: 'true',
    });
    expect(init).toMatchObject({
      method: 'GET',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      headers: { Accept: 'application/x-ndjson' },
    });
    expect(Object.keys(init?.headers ?? {})).toEqual(['Accept']);
  });

  it('maps each game to a summary (players, ratings, result, clock, date, url, pgn)', async () => {
    const { fetchFn } = scriptedFetch({ [BASE]: ndjson(lichessGame()) });
    const [game] = await new LichessGameSource(BASE, fetchFn).listRecentGames('alice');
    expect(game).toEqual({
      id: 'q7ZvsdUF',
      provider: 'lichess',
      white: 'Alice',
      black: 'Bob',
      whiteRating: 1850,
      blackRating: 1790,
      result: '1-0',
      playedAt: new Date(1_700_000_300_000),
      timeControl: '3+2',
      speed: 'blitz',
      url: 'https://lichess.org/q7ZvsdUF',
      pgn: PGN,
    });
  });

  it('names AI and anonymous players, and formats correspondence games', async () => {
    const game = lichessGame({
      players: { white: { aiLevel: 4 }, black: {} },
      clock: undefined,
      daysPerTurn: 3,
    });
    const { fetchFn } = scriptedFetch({ [BASE]: ndjson(game) });
    const [summary] = await new LichessGameSource(BASE, fetchFn).listRecentGames('alice');
    expect(summary).toMatchObject({
      white: 'Stockfish level 4',
      black: 'Anonymous',
      whiteRating: null,
      timeControl: '3 days/move',
    });
  });

  it('skips variants and games aborted before the first move', async () => {
    const { fetchFn } = scriptedFetch({
      [BASE]: ndjson(
        lichessGame({ id: 'keep' }),
        lichessGame({ id: 'c960', variant: 'chess960' }),
        lichessGame({ id: 'empty', moves: '' }),
        lichessGame({ id: 'fromPos', variant: 'fromPosition' }),
      ),
    });
    const games = await new LichessGameSource(BASE, fetchFn).listRecentGames('alice');
    expect(games.map((g) => g.id)).toEqual(['keep', 'fromPos']);
  });

  it('returns [] for a user without games, and caps max', async () => {
    const { fetchFn, requests } = scriptedFetch({ [BASE]: ndjson() });
    await expect(
      new LichessGameSource(BASE, fetchFn).listRecentGames('alice', { max: 500 }),
    ).resolves.toEqual([]);
    expect(new URL(requests[0]!.url).searchParams.get('max')).toBe(String(LICHESS_MAX_GAMES));
  });

  it('maps 404 → not-found, 429 → rate-limited (60 s default), other statuses → bad-response', async () => {
    const source = (reply: Response) =>
      new LichessGameSource(BASE, scriptedFetch({ [BASE]: reply }).fetchFn);
    await expect(
      source(json({ error: 'Not found' }, 404)).listRecentGames('ghost'),
    ).rejects.toMatchObject({
      name: 'GameSourceError',
      code: 'not-found',
      provider: 'lichess',
    });
    await expect(
      source(new Response('', { status: 429 })).listRecentGames('a1'),
    ).rejects.toMatchObject({
      code: 'rate-limited',
      retryAfterSeconds: 60,
      message: 'Lichess is rate-limiting requests. Try again in 60 s.',
    });
    await expect(
      source(new Response('', { status: 429, headers: { 'Retry-After': '12' } })).listRecentGames(
        'a1',
      ),
    ).rejects.toMatchObject({ code: 'rate-limited', retryAfterSeconds: 12 });
    await expect(
      source(new Response('', { status: 503 })).listRecentGames('a1'),
    ).rejects.toMatchObject({
      code: 'bad-response',
    });
  });

  it('maps a fetch TypeError (offline, CORS, blocked) to a network error', async () => {
    const { fetchFn } = scriptedFetch({ [BASE]: new TypeError('Failed to fetch') });
    const error = await new LichessGameSource(BASE, fetchFn)
      .listRecentGames('alice')
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(GameSourceError);
    expect(error).toMatchObject({ code: 'network' });
  });

  it('rejects malformed NDJSON as bad-response', async () => {
    const { fetchFn } = scriptedFetch({ [BASE]: new Response('{"id":\n') });
    await expect(
      new LichessGameSource(BASE, fetchFn).listRecentGames('alice'),
    ).rejects.toMatchObject({ code: 'bad-response' });
  });

  it('lets an abort through as AbortError', async () => {
    const { fetchFn } = scriptedFetch({ [BASE]: ndjson() });
    await expect(
      new LichessGameSource(BASE, fetchFn).listRecentGames('alice', {
        signal: AbortSignal.abort(),
      }),
    ).rejects.toMatchObject({ name: 'AbortError' });
  });
});
