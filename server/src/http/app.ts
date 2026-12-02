import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import Fastify, { type FastifyInstance } from 'fastify';
import type { AuthService } from '../application/AuthService.ts';
import type { GameHistoryService } from '../application/GameHistoryService.ts';
import type { ServerConfig } from '../config/env.ts';
import { errorBody, handleError } from './errors.ts';
import { registerCsrfProtection } from './plugins/csrf.ts';
import { authRoutes } from './routes/auth.ts';
import { gameRoutes } from './routes/games.ts';

export interface AppDeps {
  readonly auth: AuthService;
  readonly history: GameHistoryService;
  /** Resolves when the database answers; used by the health check. */
  readonly pingDatabase: () => Promise<void>;
}

/** Default body limit: auth payloads are tiny. The save route raises its own limit. */
const DEFAULT_BODY_LIMIT_BYTES = 64 * 1024;
const RATE_LIMIT_WINDOW_MS = 60_000;
const CORS_MAX_AGE_SECONDS = 600;
const HTTP_SERVICE_UNAVAILABLE = 503;
const HTTP_NOT_FOUND = 404;

/** Builds the Fastify app without listening, so tests drive it with `app.inject()`. */
export async function buildApp(config: ServerConfig, deps: AppDeps): Promise<FastifyInstance> {
  const app = Fastify({
    logger:
      config.env === 'test'
        ? false
        : {
            level: config.logLevel,
            // Belt and braces: the default serializers omit headers, but never log credentials.
            redact: [
              'req.headers.cookie',
              'req.headers.authorization',
              'res.headers["set-cookie"]',
            ],
          },
    // Trust exactly N proxy hops (nginx in Compose = 1) so request.ip, the rate-limit key,
    // is the client address and cannot be spoofed with an extra X-Forwarded-For entry.
    trustProxy: (_address: string, hop: number) => hop < config.trustProxyHops,
    bodyLimit: DEFAULT_BODY_LIMIT_BYTES,
  });

  // JSON only. `text/plain` is a CORS-"simple" content type that a cross-site <form> can send
  // without a preflight; removing its parser closes that classic CSRF vector (415 instead).
  app.removeContentTypeParser('text/plain');

  app.setErrorHandler(handleError);
  app.setNotFoundHandler((_request, reply) =>
    reply.status(HTTP_NOT_FOUND).send(errorBody('not-found', 'Route not found')),
  );

  await app.register(helmet, {
    contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
    crossOriginResourcePolicy: { policy: 'same-origin' },
  });
  // The SPA calls the API same-origin (nginx / Vite proxy), which needs no CORS at all. Only
  // the configured origins may call it cross-origin, and only with these methods and headers.
  await app.register(cors, {
    origin: (origin, callback) => {
      callback(null, origin !== undefined && config.allowedOrigins.includes(origin));
    },
    credentials: true,
    methods: ['GET', 'POST', 'DELETE'],
    allowedHeaders: ['Content-Type'],
    maxAge: CORS_MAX_AGE_SECONDS,
  });
  await app.register(cookie);
  await app.register(rateLimit, {
    global: true,
    max: config.apiRateLimitMax,
    timeWindow: RATE_LIMIT_WINDOW_MS,
  });
  registerCsrfProtection(app, config.allowedOrigins);

  app.addHook('onSend', async (_request, reply) => {
    // Responses carry private data: never let a browser or proxy cache them.
    void reply.header('Cache-Control', 'no-store');
  });

  app.decorateRequest('user', null);

  app.get('/api/health', { config: { rateLimit: false } }, async (_request, reply) => {
    try {
      await deps.pingDatabase();
      return { status: 'ok' };
    } catch {
      return reply.status(HTTP_SERVICE_UNAVAILABLE).send({ status: 'degraded' });
    }
  });

  const cookieSettings = { secure: config.cookieSecure };
  authRoutes(app, { auth: deps.auth, cookie: cookieSettings, rateLimit: config.authRateLimit });
  gameRoutes(app, { auth: deps.auth, history: deps.history, cookie: cookieSettings });

  return app;
}
