import { describe, expect, it } from 'vitest';
import {
  CHESSCOM_MAX_ARCHIVES_SCANNED,
  ChessComGameSource,
  chessComTimeControl,
} from './ChessComGameSource';
import { json, scriptedFetch } from '@tests/helpers/scriptedFetch';

const BASE = 'https://api.chess.com';
const ARCHIVES = `${BASE}/pub/player/hikaru/games/archives`;
const month = (m: string) => `${BASE}/pub/player/hikaru/games/2026/${m}`;
const pgn = (result: string) => `[Event "Live Chess"]\n[Result "${result}"]\n\n1. e4 e5 ${result}`;

const chessComGame = (endTime: number, overrides: Record<string, unknown> = {}) => ({
  url: `https://www.chess.com/game/live/${endTime}`,
  pgn: pgn('1-0'),
  time_control: '180+2',
  end_time: endTime,
  rated: true,
  uuid: `uuid-${endTime}`,
  time_class: 'blitz',
  rules: 'chess',
  white: { rating: 3300, result: 'win', username: 'Hikaru' },
  black: { rating: 3100, result: 'resigned', username: 'Opponent' },
  ...overrides,
});

describe('ChessComGameSource', () => {
  it('lowercases the username, reads the newest archive first, and sorts games newest first', async () => {
    const { fetchFn, requests } = scriptedFetch({
      [ARCHIVES]: json({ archives: [month('10'), month('11'), month('12')] }),
      [month('12')]: json({ games: [chessComGame(100), chessComGame(300), chessComGame(200)] }),
    });
    const games = await new ChessComGameSource(BASE, fetchFn).listRecentGames('Hikaru', { max: 2 });
    expect(requests.map((r) => r.url)).toEqual([ARCHIVES, month('12')]);
    expect(games.map((g) => g.id)).toEqual(['uuid-300', 'uuid-200']);
    expect(games[0]).toEqual({
      id: 'uuid-300',
      provider: 'chesscom',
      white: 'Hikaru',
      black: 'Opponent',
      whiteRating: 3300,
      blackRating: 3100,
      result: '1-0',
      playedAt: new Date(300_000),
      timeControl: '3+2',
      speed: 'blitz',
      url: 'https://www.chess.com/game/live/300',
      pgn: pgn('1-0'),
    });
    expect(requests[0]!.init).toMatchObject({ credentials: 'omit', referrerPolicy: 'no-referrer' });
    expect(requests[0]!.init?.headers).toBeUndefined();
  });

  it('walks older archives one at a time until max is reached, within the scan limit', async () => {
    const archives = ['07', '08', '09', '10', '11', '12'].map(month);
    const routes = Object.fromEntries(
      archives.map((a, i) => [a, json({ games: [chessComGame(1000 + i)] })]),
    );
    const { fetchFn, requests } = scriptedFetch({ [ARCHIVES]: json({ archives }), ...routes });
    const games = await new ChessComGameSource(BASE, fetchFn).listRecentGames('hikaru', {
      max: 10,
    });
    expect(games).toHaveLength(CHESSCOM_MAX_ARCHIVES_SCANNED);
    expect(requests.slice(1).map((r) => r.url)).toEqual(['12', '11', '10'].map(month));
  });

  it('keeps standard chess only', async () => {
    const { fetchFn } = scriptedFetch({
      [ARCHIVES]: json({ archives: [month('12')] }),
      [month('12')]: json({
        games: [
          chessComGame(1),
          chessComGame(2, { rules: 'chess960' }),
          chessComGame(3, { pgn: undefined }),
        ],
      }),
    });
    const games = await new ChessComGameSource(BASE, fetchFn).listRecentGames('hikaru');
    expect(games.map((g) => g.id)).toEqual(['uuid-1']);
  });

  it('returns [] when the player has no archive', async () => {
    const { fetchFn } = scriptedFetch({ [ARCHIVES]: json({ archives: [] }) });
    await expect(new ChessComGameSource(BASE, fetchFn).listRecentGames('hikaru')).resolves.toEqual(
      [],
    );
  });

  it('never follows an archive URL outside the configured API host', async () => {
    const { fetchFn, requests } = scriptedFetch({
      [ARCHIVES]: json({ archives: ['https://evil.example/pub/player/hikaru/games/2026/12'] }),
    });
    await expect(new ChessComGameSource(BASE, fetchFn).listRecentGames('hikaru')).resolves.toEqual(
      [],
    );
    expect(requests).toHaveLength(1);
  });

  it('maps 404 → not-found, 429 → rate-limited, malformed JSON → bad-response', async () => {
    const source = (reply: Response) =>
      new ChessComGameSource(BASE, scriptedFetch({ [ARCHIVES]: reply }).fetchFn);
    await expect(
      source(json({ code: 0, message: 'User "x" not found.' }, 404)).listRecentGames('hikaru'),
    ).rejects.toMatchObject({ code: 'not-found', provider: 'chesscom' });
    await expect(
      source(new Response('', { status: 429, headers: { 'Retry-After': '5' } })).listRecentGames(
        'hikaru',
      ),
    ).rejects.toMatchObject({ code: 'rate-limited', retryAfterSeconds: 5 });
    await expect(source(new Response('<html>')).listRecentGames('hikaru')).rejects.toMatchObject({
      code: 'bad-response',
    });
    await expect(
      source(json({ unexpected: true })).listRecentGames('hikaru'),
    ).rejects.toMatchObject({
      code: 'bad-response',
    });
  });

  it('formats Chess.com time controls', () => {
    expect(chessComTimeControl('180')).toBe('3+0');
    expect(chessComTimeControl('600+5')).toBe('10+5');
    expect(chessComTimeControl('30')).toBe('30s+0');
    expect(chessComTimeControl('1/86400')).toBe('1 day/move');
    expect(chessComTimeControl('1/259200')).toBe('3 days/move');
    expect(chessComTimeControl(null)).toBe('—');
  });
});
