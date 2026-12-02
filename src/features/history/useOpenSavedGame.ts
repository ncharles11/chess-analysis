import { useCallback, useState } from 'react';
import { BackendError, SavedGameFormatError } from '@/application';
import { useContainer } from '@/di';
import { selectRetryItems, type RetryScope } from '@/domain';
import { useAnalysisActions, useRetryStore, useSessionStore, useUiStore } from '@/state';

/** Opens a saved analysis on the board (optionally straight into retry mode). */
export function useOpenSavedGame() {
  const { openSavedGame } = useContainer();
  const { loadAnalyzedGame } = useAnalysisActions();
  const { showPage } = useUiStore((s) => s.actions);
  const { start } = useRetryStore((s) => s.actions);
  const { signedOut } = useSessionStore((s) => s.actions);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const open = useCallback(
    async (id: string, retry: RetryScope | null = null) => {
      setOpeningId(id);
      setError(null);
      try {
        const { game, analysis } = await openSavedGame(id);
        loadAnalyzedGame(game, analysis, id);
        if (retry) start(selectRetryItems(analysis, retry), retry);
        showPage('analysis');
      } catch (err) {
        if (err instanceof BackendError && err.code === 'unauthorized') signedOut();
        setError(
          err instanceof BackendError || err instanceof SavedGameFormatError
            ? err.message
            : 'Could not open this game.',
        );
      } finally {
        setOpeningId(null);
      }
    },
    [openSavedGame, loadAnalyzedGame, showPage, start, signedOut],
  );
  return { open, openingId, error };
}
