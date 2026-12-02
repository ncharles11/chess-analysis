import type { FastifyReply, FastifyRequest } from 'fastify';
import type { AuthService } from '../../application/AuthService.ts';
import { AppError } from '../../domain/errors.ts';
import type { User } from '../../domain/types.ts';

declare module 'fastify' {
  interface FastifyRequest {
    /** Set by `requireUser` on protected routes. */
    user: User | null;
  }
}

/**
 * Cookie attributes (architecture.md §15.3):
 *  - HttpOnly: unreadable from JavaScript, so an XSS cannot exfiltrate the session;
 *  - SameSite=Strict: never sent on cross-site requests (first CSRF layer);
 *  - Secure + `__Host-` prefix: HTTPS only, host-only, Path=/ (no subdomain can overwrite it).
 * `__Host-` requires Secure, so plain-HTTP deployments (COOKIE_SECURE=false) use the bare name.
 */
export interface SessionCookieSettings {
  readonly secure: boolean;
}

export const sessionCookieName = ({ secure }: SessionCookieSettings): string =>
  secure ? '__Host-chess_session' : 'chess_session';

export function setSessionCookie(
  reply: FastifyReply,
  settings: SessionCookieSettings,
  token: string,
  expiresAt: Date,
): void {
  void reply.setCookie(sessionCookieName(settings), token, {
    httpOnly: true,
    secure: settings.secure,
    sameSite: 'strict',
    path: '/',
    expires: expiresAt,
  });
}

export function clearSessionCookie(reply: FastifyReply, settings: SessionCookieSettings): void {
  void reply.clearCookie(sessionCookieName(settings), {
    httpOnly: true,
    secure: settings.secure,
    sameSite: 'strict',
    path: '/',
  });
}

export const readSessionToken = (
  request: FastifyRequest,
  settings: SessionCookieSettings,
): string | undefined => request.cookies[sessionCookieName(settings)];

/** preHandler for protected routes: resolves the cookie to a user or answers 401. */
export const requireUser =
  (auth: AuthService, settings: SessionCookieSettings) =>
  async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    const resolved = await auth.resolve(readSessionToken(request, settings));
    if (!resolved) throw new AppError('unauthorized', 'Sign in to use your game history');
    request.user = resolved.user;
    const token = readSessionToken(request, settings);
    if (resolved.renewedUntil && token) {
      setSessionCookie(reply, settings, token, resolved.renewedUntil);
    }
  };

/** The authenticated user inside a handler guarded by `requireUser`. */
export function currentUser(request: FastifyRequest): User {
  if (!request.user) throw new AppError('unauthorized', 'Not signed in');
  return request.user;
}
