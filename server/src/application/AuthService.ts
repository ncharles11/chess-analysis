import { AppError } from '../domain/errors.ts';
import type { User } from '../domain/types.ts';
import type { Clock, PasswordHasher, SessionRepository, UserRepository } from './ports.ts';
import { generateSessionToken, hashSessionToken, isWellFormedToken } from './sessionTokens.ts';

export interface AuthServiceDeps {
  readonly users: UserRepository;
  readonly sessions: SessionRepository;
  readonly hasher: PasswordHasher;
  readonly clock: Clock;
  readonly sessionTtlMs: number;
}

export interface AuthenticatedSession {
  readonly user: User;
  /** Raw token for the cookie. Never stored or logged server-side. */
  readonly token: string;
  readonly expiresAt: Date;
}

export interface ResolvedSession {
  readonly user: User;
  /** Set when the session was renewed (sliding expiry): the cookie must be re-sent. */
  readonly renewedUntil: Date | null;
}

/** Trims and lower-cases an e-mail so "Bob@X.org " and "bob@x.org" are one account. */
export const normalizeEmail = (email: string): string => email.trim().toLowerCase();

/**
 * Sign-up, login, logout and cookie-session resolution.
 * Sessions are server-side rows keyed by the SHA-256 of a random token (architecture.md §15).
 */
export class AuthService {
  private readonly deps: AuthServiceDeps;
  /** Hash verified when the e-mail is unknown, so both paths cost one argon2 verification. */
  private timingDummyHash: Promise<string> | null = null;

  constructor(deps: AuthServiceDeps) {
    this.deps = deps;
  }

  async signUp(input: {
    email: string;
    password: string;
    displayName: string | null;
  }): Promise<AuthenticatedSession> {
    const passwordHash = await this.deps.hasher.hash(input.password);
    const user = await this.deps.users.create({
      email: normalizeEmail(input.email),
      passwordHash,
      displayName: input.displayName,
    });
    return this.openSession(user);
  }

  async logIn(input: { email: string; password: string }): Promise<AuthenticatedSession> {
    const found = await this.deps.users.findByEmail(normalizeEmail(input.email));
    if (!found) {
      // Equalise timing with the "wrong password" path to avoid user enumeration by latency.
      this.timingDummyHash ??= this.deps.hasher.hash('timing-equaliser-not-a-password');
      await this.deps.hasher.verify(await this.timingDummyHash, input.password);
      throw new AppError('invalid-credentials', 'Wrong e-mail or password');
    }
    const valid = await this.deps.hasher.verify(found.passwordHash, input.password);
    if (!valid) throw new AppError('invalid-credentials', 'Wrong e-mail or password');
    const { passwordHash: _omit, ...user } = found;
    return this.openSession(user);
  }

  async logOut(token: string | undefined): Promise<void> {
    if (!token || !isWellFormedToken(token)) return;
    await this.deps.sessions.delete(hashSessionToken(token));
  }

  /**
   * The user behind a cookie token, or null. Sliding expiry: once less than half the TTL
   * remains, the session is extended to a full TTL from now.
   */
  async resolve(token: string | undefined): Promise<ResolvedSession | null> {
    if (!token || !isWellFormedToken(token)) return null;
    const tokenHash = hashSessionToken(token);
    const now = this.deps.clock();
    const found = await this.deps.sessions.findUser(tokenHash, now);
    if (!found) return null;
    const remaining = found.session.expiresAt.getTime() - now.getTime();
    if (remaining > this.deps.sessionTtlMs / 2) return { user: found.user, renewedUntil: null };
    const renewedUntil = new Date(now.getTime() + this.deps.sessionTtlMs);
    await this.deps.sessions.extend(tokenHash, renewedUntil);
    return { user: found.user, renewedUntil };
  }

  purgeExpiredSessions(): Promise<number> {
    return this.deps.sessions.deleteExpired(this.deps.clock());
  }

  /** A NEW token on every login (no session fixation). */
  private async openSession(user: User): Promise<AuthenticatedSession> {
    const token = generateSessionToken();
    const now = this.deps.clock();
    const expiresAt = new Date(now.getTime() + this.deps.sessionTtlMs);
    await this.deps.sessions.create({
      tokenHash: hashSessionToken(token),
      userId: user.id,
      createdAt: now,
      expiresAt,
    });
    return { user, token, expiresAt };
  }
}
