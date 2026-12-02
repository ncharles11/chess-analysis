import { GAME_PROVIDER_LABELS, GameSourceError, type GameProvider } from '@/application';
import type { GameResult } from '@/domain';

/** `fetch`-compatible function, injectable so adapters are tested without a network. */
export type FetchFn = (input: string, init?: RequestInit) => Promise<Response>;

/** Lichess asks API clients to wait a full minute after a 429. Used when no Retry-After is sent. */
export const DEFAULT_RATE_LIMIT_WAIT_SECONDS = 60;

const HTTP_NOT_FOUND = 404;
const HTTP_TOO_MANY_REQUESTS = 429;

const isAbortError = (error: unknown): boolean =>
  error instanceof DOMException && error.name === 'AbortError';

/** Seconds from a Retry-After header (delta-seconds or HTTP date), else the default wait. */
export function retryAfterSeconds(header: string | null, now: number = Date.now()): number {
  if (header === null) return DEFAULT_RATE_LIMIT_WAIT_SECONDS;
  const seconds = Number(header);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.ceil(seconds);
  const date = Date.parse(header);
  return Number.isNaN(date)
    ? DEFAULT_RATE_LIMIT_WAIT_SECONDS
    : Math.max(0, Math.ceil((date - now) / 1000));
}

/**
 * GET with the privacy defaults every public-API call uses: no cookies or credentials,
 * no Referer, and no custom identifying header (the browser's own User-Agent is the only
 * client identity; only `Accept` is added when the API needs a format). Maps transport
 * and HTTP failures to `GameSourceError`; lets an AbortError through unchanged.
 */
export async function getOrThrow(
  fetchFn: FetchFn,
  provider: GameProvider,
  url: string,
  { signal, accept }: { signal?: AbortSignal | undefined; accept?: string } = {},
): Promise<Response> {
  const label = GAME_PROVIDER_LABELS[provider];
  let response: Response;
  try {
    response = await fetchFn(url, {
      method: 'GET',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
      ...(accept ? { headers: { Accept: accept } } : {}),
      ...(signal ? { signal } : {}),
    });
  } catch (error) {
    if (isAbortError(error)) throw error;
    // fetch() rejects with a TypeError for offline, DNS, CORS and extension-blocked requests alike.
    throw new GameSourceError(
      provider,
      'network',
      `Could not reach ${label}. Check your connection, or whether a browser extension blocks the request.`,
    );
  }
  if (response.ok) return response;
  if (response.status === HTTP_NOT_FOUND) {
    throw new GameSourceError(provider, 'not-found', `${label} has no user with that name`);
  }
  if (response.status === HTTP_TOO_MANY_REQUESTS) {
    const wait = retryAfterSeconds(response.headers.get('Retry-After'));
    throw new GameSourceError(
      provider,
      'rate-limited',
      `${label} is rate-limiting requests. Try again in ${wait} s.`,
      wait,
    );
  }
  throw new GameSourceError(
    provider,
    'bad-response',
    `${label} answered with HTTP ${response.status}. Try again later.`,
  );
}

/** Reads a JSON body, mapping malformed payloads to `bad-response`. */
export async function readJson(response: Response, provider: GameProvider): Promise<unknown> {
  try {
    return (await response.json()) as unknown;
  } catch (error) {
    if (isAbortError(error)) throw error;
    throw new GameSourceError(
      provider,
      'bad-response',
      `${GAME_PROVIDER_LABELS[provider]} sent a response that could not be read`,
    );
  }
}

const RESULT_HEADER = /^\[Result\s+"([^"]*)"\]/m;
const RESULTS: readonly GameResult[] = ['1-0', '0-1', '1/2-1/2', '*'];

/** The game result from the PGN `Result` tag (both providers always write it), else '*'. */
export function pgnResult(pgn: string): GameResult {
  const value = RESULT_HEADER.exec(pgn)?.[1] ?? '*';
  return (RESULTS as readonly string[]).includes(value) ? (value as GameResult) : '*';
}

const SECONDS_PER_MINUTE = 60;
const SECONDS_PER_DAY = 86_400;

/** Live clock as "minutes+increment" ("180", 2 → "3+2"); a sub-minute base prints in seconds ("15s+0"). */
export function formatClock(initialSeconds: number, incrementSeconds: number): string {
  const base =
    initialSeconds % SECONDS_PER_MINUTE === 0
      ? String(initialSeconds / SECONDS_PER_MINUTE)
      : `${initialSeconds}s`;
  return `${base}+${incrementSeconds}`;
}

/** Correspondence time per move in days ("1 day/move", "3 days/move"). */
export function formatDaily(secondsPerMove: number): string {
  const days = Math.max(1, Math.round(secondsPerMove / SECONDS_PER_DAY));
  return `${days} day${days === 1 ? '' : 's'}/move`;
}

/** Narrowing helpers for untrusted JSON. */
export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
export const asString = (value: unknown): string | null =>
  typeof value === 'string' ? value : null;
export const asNumber = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;
