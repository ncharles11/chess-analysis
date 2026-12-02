import type {
  HistoryCursor,
  NewSavedGame,
  SavedGame,
  SavedGameSummary,
  Session,
  User,
  UserWithCredential,
} from '../domain/types.ts';

/** Driven ports implemented by infrastructure/ (PostgreSQL, argon2). */

export interface UserRepository {
  findByEmail(email: string): Promise<UserWithCredential | null>;
  /** Rejects with AppError('email-taken') when the e-mail already exists. */
  create(input: { email: string; passwordHash: string; displayName: string | null }): Promise<User>;
}

export interface SessionRepository {
  create(session: Session): Promise<void>;
  /** The session's user when the token hash exists and has not expired at `now`. */
  findUser(tokenHash: string, now: Date): Promise<{ user: User; session: Session } | null>;
  extend(tokenHash: string, expiresAt: Date): Promise<void>;
  delete(tokenHash: string): Promise<void>;
  deleteExpired(now: Date): Promise<number>;
}

export interface GameRepository {
  countForUser(userId: string): Promise<number>;
  insert(userId: string, game: NewSavedGame): Promise<SavedGameSummary>;
  /** Newest first; `limit` rows strictly after `after` (keyset pagination). */
  list(userId: string, limit: number, after: HistoryCursor | null): Promise<SavedGameSummary[]>;
  get(userId: string, id: string): Promise<SavedGame | null>;
  /** True when a row of THIS user was deleted. */
  delete(userId: string, id: string): Promise<boolean>;
}

export interface PasswordHasher {
  hash(password: string): Promise<string>;
  verify(hash: string, password: string): Promise<boolean>;
}

export type Clock = () => Date;
