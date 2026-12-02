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
  type FetchFn,
} from './http';

/** Upper bound on one listing: the picker is for RECENT games, and lichess streams 20 games/s. */
export const LICHESS_MAX_GAMES = 50;
const DEFAULT_MAX_GAMES = 20;
/** Standard chess only: the analysis pipeline does not support variants (Chess960 castling, etc.). */
const STANDARD_VARIANTS = new Set(['standard', 'fromPosition']);
const PERF_TYPES = 'ultraBullet,bullet,blitz,rapid,classical,correspondence';

/**
 * Lichess public API (no token for public games, CORS-enabled):
 *   GET {base}/api/games/user/{username}?max=N&pgnInJson=true&clocks=true&opening=true&perfType=…
 *   with `Accept: application/x-ndjson` → one JSON game per line, most recent first.
 * 404 = unknown user; 429 = rate-limited (lichess asks clients to wait 60 s).
 */
export class LichessGameSource implements GameSource {
  readonly provider = 'lichess' as const;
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
    const count = Math.min(Math.max(1, Math.floor(max)), LICHESS_MAX_GAMES);
    const query = new URLSearchParams({
      max: String(count),
      pgnInJson: 'true',
      clocks: 'true',
      opening: 'true',
      perfType: PERF_TYPES,
    });
    const url = `${this.baseUrl}/api/games/user/${encodeURIComponent(username)}?${query.toString()}`;
    const response = await getOrThrow(this.fetchFn, this.provider, url, {
      signal,
      accept: 'application/x-ndjson',
    });
    const body = await response.text();
    return body
      .split('\n')
      .filter((line) => line.trim() !== '')
      .map((line) => this.parseLine(line))
      .filter((game): game is RemoteGameSummary => game !== null);
  }

  /** One NDJSON line → summary; null for games the analyser cannot handle (variants, no moves). */
  private parseLine(line: string): RemoteGameSummary | null {
    let raw: unknown;
    try {
      raw = JSON.parse(line);
    } catch {
      throw new GameSourceError(
        this.provider,
        'bad-response',
        'Lichess sent a malformed game list',
      );
    }
    if (!isRecord(raw)) return null;
    const id = asString(raw['id']);
    const pgn = asString(raw['pgn']);
    const variant = asString(raw['variant']) ?? 'standard';
    if (!id || !pgn || !STANDARD_VARIANTS.has(variant)) return null;
    if ((asString(raw['moves']) ?? '').trim() === '') return null; // aborted before the first move

    const players = isRecord(raw['players']) ? raw['players'] : {};
    const white = lichessPlayer(players['white']);
    const black = lichessPlayer(players['black']);
    const playedAt = asNumber(raw['lastMoveAt']) ?? asNumber(raw['createdAt']) ?? 0;

    return {
      id,
      provider: this.provider,
      white: white.name,
      black: black.name,
      whiteRating: white.rating,
      blackRating: black.rating,
      result: pgnResult(pgn),
      playedAt: new Date(playedAt),
      timeControl: lichessTimeControl(raw),
      speed: asString(raw['speed']) ?? 'unknown',
      url: `${this.baseUrl}/${id}`,
      pgn,
    };
  }
}

function lichessPlayer(value: unknown): { name: string; rating: number | null } {
  if (!isRecord(value)) return { name: '?', rating: null };
  const user = isRecord(value['user']) ? value['user'] : null;
  const aiLevel = asNumber(value['aiLevel']);
  const name =
    (user && asString(user['name'])) ??
    (aiLevel === null ? 'Anonymous' : `Stockfish level ${aiLevel}`);
  return { name, rating: asNumber(value['rating']) };
}

function lichessTimeControl(raw: Record<string, unknown>): string {
  const clock = isRecord(raw['clock']) ? raw['clock'] : null;
  const initial = clock ? asNumber(clock['initial']) : null;
  const increment = clock ? asNumber(clock['increment']) : null;
  if (initial !== null && increment !== null) return formatClock(initial, increment);
  const daysPerTurn = asNumber(raw['daysPerTurn']);
  return daysPerTurn === null ? '—' : formatDaily(daysPerTurn * 86_400);
}
