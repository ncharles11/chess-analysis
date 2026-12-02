/** A signed-in user as returned by the backend. */
export interface AccountUser {
  readonly id: string;
  readonly email: string;
  readonly displayName: string | null;
}

export interface SignUpInput {
  readonly email: string;
  readonly password: string;
  readonly displayName?: string;
}

export interface LogInInput {
  readonly email: string;
  readonly password: string;
}

/**
 * Driven port (Phase 3): accounts with an httpOnly cookie session. The browser holds the
 * cookie; this port never sees or stores a token. Rejects with `BackendError`.
 */
export interface AccountApi {
  /** The user of the current session, null when signed out. */
  currentUser(options?: { signal?: AbortSignal }): Promise<AccountUser | null>;
  signUp(input: SignUpInput): Promise<AccountUser>;
  logIn(input: LogInInput): Promise<AccountUser>;
  logOut(): Promise<void>;
}
