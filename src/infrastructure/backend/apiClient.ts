import { BackendError, type BackendErrorCode } from '@/application';
import type { FetchFn } from '../game-sources/http';

const KNOWN_CODES: ReadonlySet<string> = new Set<BackendErrorCode>([
  'unauthorized',
  'invalid-credentials',
  'email-taken',
  'validation',
  'rate-limited',
  'not-found',
  'quota-exceeded',
  'payload-too-large',
  'csrf',
]);

/** Statuses a reverse proxy answers when the API container is absent or down. */
const UPSTREAM_DOWN = new Set([502, 503, 504]);
const HTTP_NOT_FOUND = 404;
const HTTP_NO_CONTENT = 204;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isAbortError = (error: unknown): boolean =>
  error instanceof DOMException && error.name === 'AbortError';

export interface RequestOptions {
  readonly method?: 'GET' | 'POST' | 'DELETE';
  readonly body?: unknown;
  readonly signal?: AbortSignal | undefined;
}

/**
 * JSON client of the accounts / history API. Same-origin only: the session is an httpOnly
 * cookie the browser attaches by itself (`credentials: 'same-origin'`); no token ever passes
 * through JavaScript. Bodies are JSON, which the server's CSRF policy requires.
 */
export class ApiClient {
  private readonly baseUrl: string;
  private readonly fetchFn: FetchFn;

  constructor(baseUrl: string, fetchFn: FetchFn = (input, init) => fetch(input, init)) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.fetchFn = fetchFn;
  }

  async request<T>(
    path: string,
    { method = 'GET', body, signal }: RequestOptions = {},
  ): Promise<T> {
    let response: Response;
    try {
      response = await this.fetchFn(`${this.baseUrl}${path}`, {
        method,
        credentials: 'same-origin',
        cache: 'no-store',
        headers: {
          Accept: 'application/json',
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        ...(signal ? { signal } : {}),
      });
    } catch (error) {
      if (isAbortError(error)) throw error;
      throw new BackendError('network', 'Could not reach the server. Check your connection.');
    }
    if (response.status === HTTP_NO_CONTENT) return undefined as T;

    const payload = await this.readJson(response);
    if (response.ok) {
      if (payload === null)
        throw new BackendError('bad-response', 'Unexpected server response', response.status);
      return payload as T;
    }
    throw this.toError(response, payload);
  }

  private async readJson(response: Response): Promise<unknown> {
    const type = response.headers.get('Content-Type') ?? '';
    if (!type.includes('application/json')) return null;
    try {
      return (await response.json()) as unknown;
    } catch (error) {
      if (isAbortError(error)) throw error;
      return null;
    }
  }

  private toError(response: Response, payload: unknown): BackendError {
    const envelope = isRecord(payload) && isRecord(payload['error']) ? payload['error'] : null;
    const code = envelope && typeof envelope['code'] === 'string' ? envelope['code'] : null;
    const message =
      envelope && typeof envelope['message'] === 'string' ? envelope['message'] : 'Request failed';
    if (code !== null && KNOWN_CODES.has(code)) {
      return new BackendError(code as BackendErrorCode, message, response.status);
    }
    // No JSON envelope: a proxy (or the static dev server) answered, not our API.
    if (
      UPSTREAM_DOWN.has(response.status) ||
      (envelope === null && response.status === HTTP_NOT_FOUND)
    ) {
      return new BackendError(
        'unavailable',
        'Accounts are not available on this deployment. Analysis still works without signing in.',
        response.status,
      );
    }
    return new BackendError(
      'server',
      `Server error (HTTP ${response.status}). Try again later.`,
      response.status,
    );
  }
}
