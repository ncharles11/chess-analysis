import { useCallback, useEffect, useRef } from 'react';
import { createAnalysisConfig } from '@/domain';
import { useContainer } from '@/di';
import { useAnalysisActions, useAnalysisStore } from '@/state';

export interface RunAnalysisOptions {
  /** Search depth per position; defaults to the container's configured depth. */
  readonly depth?: number;
}

/** Starts / cancels the analysis of the loaded game and pipes progress into the store. */
export function useRunAnalysis() {
  const { analyzeGame, defaultConfig } = useContainer();
  const game = useAnalysisStore((s) => s.game);
  const actions = useAnalysisActions();
  const controllerRef = useRef<AbortController | null>(null);

  // Abort a running analysis when another game is loaded (and on unmount).
  useEffect(() => () => controllerRef.current?.abort(), [game]);

  const run = useCallback(
    async ({ depth }: RunAnalysisOptions = {}) => {
      if (!game) return;
      controllerRef.current?.abort();
      const controller = new AbortController();
      controllerRef.current = controller;
      actions.analysisStarted(game.plies.length + 1);
      try {
        const config =
          depth === undefined || depth === defaultConfig.engine.depth
            ? defaultConfig
            : createAnalysisConfig({ engine: { depth } }, defaultConfig);
        const analysis = await analyzeGame({
          game,
          config,
          signal: controller.signal,
          onProgress: ({ done, total }) => {
            actions.analysisProgressed(done, total);
          },
          onSearchProgress: ({ depth, targetDepth }) => {
            actions.analysisSearchProgressed(depth, targetDepth);
          },
        });
        // A newer run (or a cancel) may have superseded this one while it was finishing.
        if (controllerRef.current === controller && !controller.signal.aborted) {
          actions.analysisSucceeded(analysis);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        actions.analysisFailed(err instanceof Error ? err.message : 'Analysis failed');
      }
    },
    [game, analyzeGame, defaultConfig, actions],
  );

  const cancel = useCallback(() => {
    controllerRef.current?.abort();
    actions.analysisCancelled();
  }, [actions]);
  return { run, cancel };
}
