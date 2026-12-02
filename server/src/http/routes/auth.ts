import type { FastifyInstance } from 'fastify';
import type { AuthService } from '../../application/AuthService.ts';
import { LogInBody, SignUpBody } from '../schemas.ts';
import { userJson } from '../serializers.ts';
import {
  clearSessionCookie,
  readSessionToken,
  setSessionCookie,
  type SessionCookieSettings,
} from '../plugins/session.ts';
import { errorBody } from '../errors.ts';

export interface AuthRoutesOptions {
  readonly auth: AuthService;
  readonly cookie: SessionCookieSettings;
  /** Stricter per-IP limit for the credential endpoints (brute force, sign-up spam). */
  readonly rateLimit: { readonly max: number; readonly windowMs: number };
}

const HTTP_CREATED = 201;
const HTTP_NO_CONTENT = 204;
const HTTP_UNAUTHORIZED = 401;

export function authRoutes(app: FastifyInstance, { auth, cookie, rateLimit }: AuthRoutesOptions) {
  const credentialLimit = {
    config: { rateLimit: { max: rateLimit.max, timeWindow: rateLimit.windowMs } },
  };

  app.post('/api/auth/signup', credentialLimit, async (request, reply) => {
    const body = SignUpBody.parse(request.body);
    const session = await auth.signUp({
      email: body.email,
      password: body.password,
      displayName: body.displayName ?? null,
    });
    setSessionCookie(reply, cookie, session.token, session.expiresAt);
    return reply.status(HTTP_CREATED).send({ user: userJson(session.user) });
  });

  app.post('/api/auth/login', credentialLimit, async (request, reply) => {
    const body = LogInBody.parse(request.body);
    const session = await auth.logIn(body);
    setSessionCookie(reply, cookie, session.token, session.expiresAt);
    return { user: userJson(session.user) };
  });

  app.post('/api/auth/logout', async (request, reply) => {
    await auth.logOut(readSessionToken(request, cookie));
    clearSessionCookie(reply, cookie);
    return reply.status(HTTP_NO_CONTENT).send();
  });

  app.get('/api/auth/me', async (request, reply) => {
    const resolved = await auth.resolve(readSessionToken(request, cookie));
    if (!resolved) {
      return reply.status(HTTP_UNAUTHORIZED).send(errorBody('unauthorized', 'Not signed in'));
    }
    const token = readSessionToken(request, cookie);
    if (resolved.renewedUntil && token) {
      setSessionCookie(reply, cookie, token, resolved.renewedUntil);
    }
    return { user: userJson(resolved.user) };
  });
}
