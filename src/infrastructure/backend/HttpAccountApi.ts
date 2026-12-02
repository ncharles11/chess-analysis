import {
  BackendError,
  type AccountApi,
  type AccountUser,
  type LogInInput,
  type SignUpInput,
} from '@/application';
import type { ApiClient } from './apiClient';

interface UserEnvelope {
  readonly user: AccountUser;
}

const toUser = ({ user }: UserEnvelope): AccountUser => ({
  id: user.id,
  email: user.email,
  displayName: user.displayName,
});

/** `AccountApi` over the backend's /api/auth routes (docs/backend-api.md). */
export class HttpAccountApi implements AccountApi {
  private readonly client: ApiClient;

  constructor(client: ApiClient) {
    this.client = client;
  }

  async currentUser(options: { signal?: AbortSignal } = {}): Promise<AccountUser | null> {
    try {
      return toUser(
        await this.client.request<UserEnvelope>('/auth/me', { signal: options.signal }),
      );
    } catch (error) {
      if (error instanceof BackendError && error.code === 'unauthorized') return null;
      throw error;
    }
  }

  async signUp(input: SignUpInput): Promise<AccountUser> {
    return toUser(
      await this.client.request<UserEnvelope>('/auth/signup', { method: 'POST', body: input }),
    );
  }

  async logIn(input: LogInInput): Promise<AccountUser> {
    return toUser(
      await this.client.request<UserEnvelope>('/auth/login', { method: 'POST', body: input }),
    );
  }

  async logOut(): Promise<void> {
    await this.client.request<undefined>('/auth/logout', { method: 'POST' });
  }
}
