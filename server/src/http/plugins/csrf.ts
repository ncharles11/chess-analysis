import type { FastifyInstance } from 'fastify';
import { errorBody } from '../errors.ts';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
/** Sec-Fetch-Site values a browser sends for requests made by our own pages. */
const TRUSTED_FETCH_SITES = new Set(['same-origin', 'none']);

export interface OriginCheckInput {
  readonly method: string;
  readonly origin: string | undefined;
  readonly secFetchSite: string | undefined;
}

/**
 * CSRF defence for cookie sessions (architecture.md §15.4), layered on top of
 * SameSite=Strict cookies and the JSON-only body parser:
 *  - safe methods never change state, so they pass;
 *  - a browser always sends `Origin` on POST/DELETE: it must be an allowed origin;
 *  - without `Origin`, Fetch Metadata (`Sec-Fetch-Site`) must say same-origin;
 *  - with neither header the caller is not a browser (curl, server-to-server), which cannot
 *    ride on a victim's cookies, so the request passes.
 */
export function isTrustedRequestOrigin(
  { method, origin, secFetchSite }: OriginCheckInput,
  allowedOrigins: readonly string[],
): boolean {
  if (SAFE_METHODS.has(method.toUpperCase())) return true;
  if (origin !== undefined) return allowedOrigins.includes(origin);
  if (secFetchSite !== undefined) return TRUSTED_FETCH_SITES.has(secFetchSite);
  return true;
}

const HTTP_FORBIDDEN = 403;

const header = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;

export function registerCsrfProtection(app: FastifyInstance, allowedOrigins: readonly string[]) {
  app.addHook('onRequest', async (request, reply) => {
    const trusted = isTrustedRequestOrigin(
      {
        method: request.method,
        origin: header(request.headers.origin),
        secFetchSite: header(request.headers['sec-fetch-site']),
      },
      allowedOrigins,
    );
    if (!trusted) {
      await reply
        .status(HTTP_FORBIDDEN)
        .send(errorBody('csrf', 'Cross-site request rejected (origin not allowed)'));
    }
  });
}
