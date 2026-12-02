import {
  GameSourceError,
  type GameSource,
  type ListRecentGamesOptions,
  type RemoteGameSummary,
} from '@/application';
import {
  asNumber,
  asString,
  formatClock,
  formatDaily,
  getOrThrow,
  isRecord,
  pgnResult,
  readJson,
  type FetchFn,
} from './http';

/** Monthly archives scanned at most (newest first) before giving up on filling `max`. */
export const CHESSCOM_MAX_ARCHIVES_SCANNED = 3;
const DEFAULT_MAX_GAMES = 20;
const MAX_GAMES = 50;
const MS_PER_SECOND = 1000;

/**
 * Chess.com Published-Data API (public, read-only, CORS-enabled, no token):
 *   GET {base}/pub/player/{username}/games/archives → { archives: [monthly archive URL, …] } (oldest first)
 *   GET <archive URL>                                → { games: [{ pgn, url, end_time, rules, … }] }
 * Archives are walked newest-first, ONE request at a time (Chess.com rate-limits parallel
 * calls with 429), until `max` games are collected or `CHESSCOM_MAX_ARCHIVES_SCANNED` months
 * were read. Only standard chess (`rules === 'chess'`) is returned.
 */
export class ChessComGameSource implements GameSource {
  readonly provider = 'chesscom' as const;
  private readonly baseUrl: string;
  private readonly fetchFn: FetchFn;

  constructor(baseUrl: string, fetchFn: FetchFn = (input, init) => globalThis.fetch(input, init)) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.fetchFn = fetchFn;
  }

  async listRecentGames(
    username: string,
    { max = DEFAULT_MAX_GAMES, signal }: ListRecentGamesOptions = {},
  ): Promise<RemoteGameSummary[]> {
    const count = Math.min(Math.max(1, Math.floor(max)), MAX_GAMES);
    // Chess.com usernames are case-insensitive but the API paths must be lowercase.
    const player = encodeURIComponent(username.toLowerCase());
    const archives = await this.archiveUrls(player, signal);

    const games: RemoteGameSummary[] = [];
    for (const archiveUrl of archives.slice(-CHESSCOM_MAX_ARCHIVES_SCANNED).reverse()) {
      games.push(...(await this.archiveGames(archiveUrl, signal)));
      if (games.length >= count) break;
    }
    return games.slice(0, count);
  }

  private async archiveUrls(player: string, signal: AbortSignal | undefined): Promise<string[]> {
    const url = `${this.baseUrl}/pub/player/${player}/games/archives`;
    const body = await readJson(
      await getOrThrow(this.fetchFn, this.provider, url, { signal }),
      this.provider,
    );
    const archives = isRecord(body) && Array.isArray(body['archives']) ? body['archives'] : null;
    if (!archives) throw this.badResponse();
    // Only follow archive URLs on the configured API host: never fetch an arbitrary URL from a payload.
    const prefix = `${this.baseUrl}/pub/player/${player}/games/`;
    return archives.filter((a): a is string => typeof a === 'string' && a.startsWith(prefix));
  }

  /** Games of one monthly archive, most recent first. */
  private async archiveGames(
    archiveUrl: string,
    signal: AbortSignal | undefined,
  ): Promise<RemoteGameSummary[]> {
    const body = await readJson(
      await getOrThrow(this.fetchFn, this.provider, archiveUrl, { signal }),
      this.provider,
    );
    const games = isRecord(body) && Array.isArray(body['games']) ? body['games'] : null;
    if (!games) throw this.badResponse();
    return games
      .map((g) => this.parseGame(g))
      .filter((g): g is RemoteGameSummary => g !== null)
      .sort((a, b) => b.playedAt.getTime() - a.playedAt.getTime());
  }

  private parseGame(raw: unknown): RemoteGameSummary | null {
    if (!isRecord(raw)) return null;
    const pgn = asString(raw['pgn']);
    const url = asString(raw['url']);
    if (!pgn || !url || asString(raw['rules']) !== 'chess') return null;
    const white = chessComPlayer(raw['white']);
    const black = chessComPlayer(raw['black']);
    const endTime = asNumber(raw['end_time']) ?? 0;
    return {
      id: asString(raw['uuid']) ?? url,
      provider: this.provider,
      white: white.name,
      black: black.name,
      whiteRating: white.rating,
      blackRating: black.rating,
      result: pgnResult(pgn),
      playedAt: new Date(endTime * MS_PER_SECOND),
      timeControl: chessComTimeControl(asString(raw['time_control'])),
      speed: asString(raw['time_class']) ?? 'unknown',
      url,
      pgn,
    };
  }

  private badResponse(): GameSourceError {
    return new GameSourceError(
      this.provider,
      'bad-response',
      'Chess.com sent a response that could not be read',
    );
  }
}

function chessComPlayer(value: unknown): { name: string; rating: number | null } {
  if (!isRecord(value)) return { name: '?', rating: null };
  return { name: asString(value['username']) ?? '?', rating: asNumber(value['rating']) };
}

/** "180" → "3+0", "180+2" → "3+2", "1/86400" (daily) → "1 day/move". */
export function chessComTimeControl(value: string | null): string {
  if (!value) return '—';
  const daily = /^1\/(\d+)$/.exec(value);
  if (daily) return formatDaily(Number(daily[1]));
  const live = /^(\d+)(?:\+(\d+))?$/.exec(value);
  if (!live) return value;
  return formatClock(Number(live[1]), Number(live[2] ?? 0));
}
