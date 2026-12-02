import { describe, expect, it } from 'vitest';
import {
  LLM_SETTINGS_STORAGE_KEY,
  LocalStorageLlmSettingsStore,
  type KeyValueStorage,
} from './LocalStorageLlmSettingsStore';

const memoryStorage = (): KeyValueStorage & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
};

describe('LocalStorageLlmSettingsStore', () => {
  it('saves, loads and clears the settings', () => {
    const storage = memoryStorage();
    const store = new LocalStorageLlmSettingsStore(storage);
    expect(store.load()).toBeNull();
    store.save({ baseUrl: 'http://localhost:11434', model: 'llama3.2:3b' });
    expect(store.load()).toEqual({ baseUrl: 'http://localhost:11434', model: 'llama3.2:3b' });
    store.clear();
    expect(storage.data.has(LLM_SETTINGS_STORAGE_KEY)).toBe(false);
  });

  it('ignores corrupted values and survives missing or throwing storage', () => {
    const storage = memoryStorage();
    storage.data.set(LLM_SETTINGS_STORAGE_KEY, '{not json');
    expect(new LocalStorageLlmSettingsStore(storage).load()).toBeNull();
    storage.data.set(LLM_SETTINGS_STORAGE_KEY, JSON.stringify({ baseUrl: 42 }));
    expect(new LocalStorageLlmSettingsStore(storage).load()).toBeNull();
    const none = new LocalStorageLlmSettingsStore(null);
    none.save({ baseUrl: 'x', model: null });
    expect(none.load()).toBeNull();
    const throwing: KeyValueStorage = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('quota');
      },
      removeItem: () => {
        throw new Error('denied');
      },
    };
    const store = new LocalStorageLlmSettingsStore(throwing);
    expect(() => {
      store.save({ baseUrl: 'x', model: null });
      store.clear();
    }).not.toThrow();
    expect(store.load()).toBeNull();
  });
});
