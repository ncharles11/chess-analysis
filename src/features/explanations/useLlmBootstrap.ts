import { useCallback, useEffect } from 'react';
import { useContainer } from '@/di';
import { useLlmStore } from '@/state';
import { explanationErrorMessage, toModelOptions } from './llmMessages';

/** Lists Ollama's models at `baseUrl` and records the connection status in the store. */
export function useProbeOllama() {
  const { llm } = useContainer();
  const { checking, connected, connectionFailed } = useLlmStore((s) => s.actions);
  return useCallback(
    async (baseUrl: string, signal?: AbortSignal): Promise<boolean> => {
      checking();
      try {
        connected(toModelOptions(await llm.listModels(baseUrl, signal)));
        return true;
      } catch (error) {
        if (signal?.aborted) return false;
        connectionFailed(explanationErrorMessage(error));
        return false;
      }
    },
    [llm, checking, connected, connectionFailed],
  );
}

/**
 * Loads the saved Ollama settings at startup and, when a model was chosen before, checks that
 * Ollama still answers. Nothing is requested from Ollama until the user configured it once.
 */
export function useLlmBootstrap(): void {
  const { llm, env } = useContainer();
  const { configure } = useLlmStore((s) => s.actions);
  const probe = useProbeOllama();

  useEffect(() => {
    const saved = llm.settings.load();
    configure(saved ?? { baseUrl: env.ollamaBaseUrl, model: null });
    if (!saved?.model) return;
    const controller = new AbortController();
    void probe(saved.baseUrl, controller.signal);
    return () => {
      controller.abort();
    };
  }, [llm, env, configure, probe]);
}
