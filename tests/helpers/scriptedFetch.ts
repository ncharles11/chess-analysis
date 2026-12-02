import type { FetchFn } from '@/infrastructure/game-sources/http';

/** One scripted answer: a Response, or an Error that fetch() rejects with. */
export type ScriptedReply = Response | Error;

/**
 * Test double for `fetch`: answers by URL prefix and records every request (URL + init),
 * so tests can assert what leaves the browser (headers, credentials, referrer).
 */
export function scriptedFetch(routes: Record<string, ScriptedReply | (() => ScriptedReply)>) {
  const requests: { url: string; init: RequestInit | undefined }[] = [];
  const fetchFn: FetchFn = (url, init) => {
    requests.push({ url, init });
    if (init?.signal?.aborted) {
      return Promise.reject(new DOMException('The operation was aborted.', 'AbortError'));
    }
    const key = Object.keys(routes)
      .sort((a, b) => b.length - a.length)
      .find((prefix) => url.startsWith(prefix));
    const route = key === undefined ? undefined : routes[key];
    const reply = typeof route === 'function' ? route() : route;
    if (reply === undefined) return Promise.reject(new Error(`unscripted URL ${url}`));
    return reply instanceof Error ? Promise.reject(reply) : Promise.resolve(reply);
  };
  return { fetchFn, requests };
}

export const json = (body: unknown, status = 200, headers: Record<string, string> = {}): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
