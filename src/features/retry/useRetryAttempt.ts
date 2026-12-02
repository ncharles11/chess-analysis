import { useCallback, useEffect, useRef } from 'react';
import { useContainer } from '@/di';
import { useAnalysisStore, useRetryStore } from '@/state';

/** Submits a move for the current retry position and records the engine's verdict. */
export function useRetryAttempt() {
  const { evaluateRetryAttempt } = useContainer();
  const analysis = useAnalysisStore((s) => s.analysis);
  const item = useRetryStore((s) => s.items.at(s.index));
  const { evaluating, attempted, failed } = useRetryStore((s) => s.actions);
  const controllerRef = useRef<AbortController | null>(null);

  // Leaving the position (next, exit, new game) cancels a running search.
  useEffect(() => () => controllerRef.current?.abort(), [item]);

  return useCallback(
    async (uci: string): Promise<boolean> => {
      if (!item || !analysis) return false;
      const ply = analysis.plies.at(item.plyIndex);
      if (!ply) return false;
      controllerRef.current?.abort();
      const controller = new AbortController();
      controllerRef.current = controller;
      evaluating();
      try {
        const outcome = await evaluateRetryAttempt({
          ply,
          uci,
          config: analysis.config,
          signal: controller.signal,
        });
        if (controller.signal.aborted) return false;
        if (!outcome) {
          failed('That move is not legal here.');
          return false;
        }
        attempted({
          san: outcome.san,
          uci: outcome.uci,
          accepted: outcome.accepted,
          classification: outcome.result.classification,
          deltaWin: outcome.result.metrics.deltaWin,
        });
        return true;
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return false;
        failed(error instanceof Error ? error.message : 'The engine could not evaluate the move.');
        return false;
      }
    },
    [item, analysis, evaluateRetryAttempt, evaluating, attempted, failed],
  );
}
