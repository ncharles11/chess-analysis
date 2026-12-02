import { z } from 'zod';

/** Values `COOKIE_SECURE=false`, `0`, `no` and `off` all mean false; anything else is rejected. */
const booleanFlag = (fallback: boolean) =>
  z
    .enum(['true', 'false', '1', '0', 'yes', 'no', 'on', 'off'])
    .optional()
    .transform((value) =>
      value === undefined ? fallback : ['true', '1', 'yes', 'on'].includes(value),
    );

const positiveInt = (fallback: number, max: number) =>
  z.coerce.number().int().positive().max(max).default(fallback);

const originList = z
  .string()
  .default('http://localhost:8080,http://localhost:5173')
  .transform((raw, ctx) => {
    const origins = raw
      .split(',')
      .map((entry) => entry.trim())
      .filter((entry) => entry.length > 0);
    for (const origin of origins) {
      // An origin is scheme://host[:port] with nothing after it: compare with URL.origin.
      if (!URL.canParse(origin) || new URL(origin).origin !== origin) {
        ctx.addIssue({ code: 'custom', message: 'each entry must be an origin like https://host' });
        return z.NEVER;
      }
    }
    return origins;
  });

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  HOST: z.string().min(1).default('0.0.0.0'),
  PORT: positiveInt(3000, 65_535),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  DATABASE_URL: z
    .string()
    .refine((value) => /^postgres(ql)?:\/\//.test(value), 'must be a postgres:// URL'),
  /** Run pending migrations when the server boots (the Compose service does). */
  RUN_MIGRATIONS: booleanFlag(false),
  /** Origins allowed to make state-changing requests (CSRF check) and cross-origin calls (CORS). */
  ALLOWED_ORIGINS: originList,
  /** Secure cookies need HTTPS; browsers also accept them on http://localhost. */
  COOKIE_SECURE: booleanFlag(true),
  SESSION_TTL_HOURS: positiveInt(24 * 14, 24 * 365),
  /** Number of reverse-proxy hops to trust for X-Forwarded-For (0 = none, nginx in Compose = 1). */
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(10).default(0),
  AUTH_RATE_LIMIT_MAX: positiveInt(10, 10_000),
  AUTH_RATE_LIMIT_WINDOW_MS: positiveInt(60_000, 86_400_000),
  API_RATE_LIMIT_MAX: positiveInt(300, 100_000),
  MAX_GAMES_PER_USER: positiveInt(500, 100_000),
});

export interface ServerConfig {
  readonly env: 'development' | 'production' | 'test';
  readonly host: string;
  readonly port: number;
  readonly logLevel: string;
  readonly databaseUrl: string;
  readonly runMigrations: boolean;
  readonly allowedOrigins: readonly string[];
  readonly cookieSecure: boolean;
  readonly sessionTtlMs: number;
  readonly trustProxyHops: number;
  readonly authRateLimit: { readonly max: number; readonly windowMs: number };
  readonly apiRateLimitMax: number;
  readonly maxGamesPerUser: number;
}

/** Thrown at startup. Lists variable NAMES only: values may be secrets (DATABASE_URL). */
export class ConfigError extends Error {
  constructor(names: readonly string[]) {
    super(`Invalid or missing environment variables: ${names.join(', ')} (see .env.example)`);
    this.name = 'ConfigError';
  }
}

const MS_PER_HOUR = 3_600_000;

export function loadConfig(raw: NodeJS.ProcessEnv = process.env): ServerConfig {
  const parsed = EnvSchema.safeParse(raw);
  if (!parsed.success) {
    const names = [...new Set(parsed.error.issues.map((issue) => String(issue.path[0])))];
    throw new ConfigError(names);
  }
  const env = parsed.data;
  return {
    env: env.NODE_ENV,
    host: env.HOST,
    port: env.PORT,
    logLevel: env.LOG_LEVEL,
    databaseUrl: env.DATABASE_URL,
    runMigrations: env.RUN_MIGRATIONS,
    allowedOrigins: env.ALLOWED_ORIGINS,
    cookieSecure: env.COOKIE_SECURE,
    sessionTtlMs: env.SESSION_TTL_HOURS * MS_PER_HOUR,
    trustProxyHops: env.TRUST_PROXY_HOPS,
    authRateLimit: { max: env.AUTH_RATE_LIMIT_MAX, windowMs: env.AUTH_RATE_LIMIT_WINDOW_MS },
    apiRateLimitMax: env.API_RATE_LIMIT_MAX,
    maxGamesPerUser: env.MAX_GAMES_PER_USER,
  };
}
