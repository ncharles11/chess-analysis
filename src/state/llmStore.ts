import { create } from 'zustand';

export interface LlmModelOption {
  readonly name: string;
  readonly parameterSize: string | null;
}

/**
 *  - unconfigured: no model chosen yet: explanations are hidden;
 *  - checking:     /api/tags in flight;
 *  - ready:        Ollama answered and the chosen model is installed;
 *  - error:        unreachable, CORS-blocked, or the model is missing (see `error`).
 */
export type LlmConnectionStatus = 'unconfigured' | 'checking' | 'ready' | 'error';

export interface LlmState {
  readonly baseUrl: string;
  readonly model: string | null;
  readonly status: LlmConnectionStatus;
  readonly models: readonly LlmModelOption[];
  readonly error: string | null;
  readonly actions: {
    configure: (settings: { baseUrl: string; model: string | null }) => void;
    checking: () => void;
    connected: (models: readonly LlmModelOption[]) => void;
    connectionFailed: (message: string) => void;
  };
}

export const useLlmStore = create<LlmState>()((set) => ({
  baseUrl: '',
  model: null,
  status: 'unconfigured',
  models: [],
  error: null,
  actions: {
    configure: ({ baseUrl, model }) => set({ baseUrl, model }),
    checking: () => set({ status: 'checking', error: null }),
    connected: (models) =>
      set((s) => {
        const installed = s.model !== null && models.some((m) => m.name === s.model);
        if (s.model === null) return { models, status: 'unconfigured', error: null };
        return installed
          ? { models, status: 'ready', error: null }
          : {
              models,
              status: 'error',
              error: `Model "${s.model}" is not installed in Ollama. Pick another model or run "ollama pull ${s.model}".`,
            };
      }),
    connectionFailed: (error) => set({ status: 'error', error }),
  },
}));

/** Explanations are offered only when a model is chosen and Ollama answered. */
export const selectLlmReady = (s: LlmState): boolean => s.status === 'ready' && s.model !== null;
