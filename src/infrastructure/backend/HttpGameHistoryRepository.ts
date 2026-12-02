import type {
  GameHistoryRepository,
  HistoryPage,
  SaveGameRequest,
  SavedGamePayload,
  SavedGameSummary,
} from '@/application';
import type { ApiClient } from './apiClient';

/** Summary as serialised by the server: dates are ISO strings. */
type SummaryJson = Omit<SavedGameSummary, 'createdAt'> & { readonly createdAt: string };
type PayloadJson = Omit<SavedGamePayload, 'createdAt'> & { readonly createdAt: string };

const withDate = <T extends { createdAt: string }>(
  row: T,
): Omit<T, 'createdAt'> & { createdAt: Date } => ({
  ...row,
  createdAt: new Date(row.createdAt),
});

/** `GameHistoryRepository` over the backend's /api/games routes. */
export class HttpGameHistoryRepository implements GameHistoryRepository {
  private readonly client: ApiClient;

  constructor(client: ApiClient) {
    this.client = client;
  }

  async save(request: SaveGameRequest): Promise<SavedGameSummary> {
    const { game } = await this.client.request<{ game: SummaryJson }>('/games', {
      method: 'POST',
      body: request,
    });
    return withDate(game);
  }

  async list(
    options: { cursor?: string | null; limit?: number; signal?: AbortSignal } = {},
  ): Promise<HistoryPage> {
    const query = new URLSearchParams();
    if (options.limit !== undefined) query.set('limit', String(options.limit));
    if (options.cursor) query.set('cursor', options.cursor);
    const suffix = query.size > 0 ? `?${query.toString()}` : '';
    const page = await this.client.request<{
      items: SummaryJson[];
      nextCursor: string | null;
      total: number;
    }>(`/games${suffix}`, { signal: options.signal });
    return { items: page.items.map(withDate), nextCursor: page.nextCursor, total: page.total };
  }

  async get(id: string, options: { signal?: AbortSignal } = {}): Promise<SavedGamePayload> {
    const { game } = await this.client.request<{ game: PayloadJson }>(
      `/games/${encodeURIComponent(id)}`,
      { signal: options.signal },
    );
    return withDate(game);
  }

  async remove(id: string): Promise<void> {
    await this.client.request<undefined>(`/games/${encodeURIComponent(id)}`, { method: 'DELETE' });
  }
}
