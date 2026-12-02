import type { LlmSettings, LlmSettingsStore } from '@/application';

export const LLM_SETTINGS_STORAGE_KEY = 'chess-analysis.llm-settings.v1';

/** Minimal Storage surface, injectable for tests. */
export type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * LLM settings in localStorage: an Ollama URL and a model name, nothing secret. Storage that
 * is unavailable (private mode, blocked cookies) degrades to "not configured".
 */
export class LocalStorageLlmSettingsStore implements LlmSettingsStore {
  private readonly storage: KeyValueStorage | null;

  constructor(storage: KeyValueStorage | null = LocalStorageLlmSettingsStore.browserStorage()) {
    this.storage = storage;
  }

  private static browserStorage(): KeyValueStorage | null {
    try {
      // Absent outside browsers (tests, SSR) although the DOM typings say otherwise.
      return typeof localStorage === 'undefined' ? null : localStorage;
    } catch {
      return null;
    }
  }

  load(): LlmSettings | null {
    try {
      const raw = this.storage?.getItem(LLM_SETTINGS_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as unknown;
      if (!isRecord(parsed) || typeof parsed['baseUrl'] !== 'string') return null;
      return {
        baseUrl: parsed['baseUrl'],
        model: typeof parsed['model'] === 'string' && parsed['model'] ? parsed['model'] : null,
      };
    } catch {
      return null;
    }
  }

  save(settings: LlmSettings): void {
    try {
      this.storage?.setItem(LLM_SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Quota or disabled storage: the settings simply do not persist.
    }
  }

  clear(): void {
    try {
      this.storage?.removeItem(LLM_SETTINGS_STORAGE_KEY);
    } catch {
      // Nothing to clear.
    }
  }
}
