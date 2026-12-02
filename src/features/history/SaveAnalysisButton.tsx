import { useState } from 'react';
import { BackendError } from '@/application';
import { useContainer } from '@/di';
import { useAnalysisActions, useAnalysisStore, useSessionStore, useUiStore } from '@/state';

const SAVE_ERRORS: Partial<Record<BackendError['code'], string>> = {
  'quota-exceeded': 'Your history is full. Delete a saved game first.',
  unauthorized: 'Your session expired. Sign in again to save.',
  'payload-too-large': 'This analysis is too large to save.',
  'rate-limited': 'Too many requests. Try again in a minute.',
};

/** "Save analysis" (§5 Phase 3). Anonymous users are invited to sign in; hidden without a backend. */
export function SaveAnalysisButton() {
  const { saveAnalysis } = useContainer();
  const game = useAnalysisStore((s) => s.game);
  const analysis = useAnalysisStore((s) => s.analysis);
  const opening = useAnalysisStore((s) => s.opening);
  const savedGameId = useAnalysisStore((s) => s.savedGameId);
  const { analysisSaved } = useAnalysisActions();
  const status = useSessionStore((s) => s.status);
  const { signedOut } = useSessionStore((s) => s.actions);
  const { openAuthDialog } = useUiStore((s) => s.actions);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!game || !analysis || status === 'checking' || status === 'unavailable') return null;

  if (status === 'anonymous') {
    return (
      <button
        type="button"
        className="btn-ghost"
        onClick={() => {
          openAuthDialog('login');
        }}
      >
        Sign in to save
      </button>
    );
  }
  if (savedGameId) {
    return (
      <span className="px-2 py-1 text-sm text-classification-best" role="status">
        ✓ Saved to history
      </span>
    );
  }

  const save = async () => {
    setPending(true);
    setError(null);
    try {
      const saved = await saveAnalysis(game, analysis, opening);
      analysisSaved(saved.id);
    } catch (err) {
      if (err instanceof BackendError && err.code === 'unauthorized') signedOut();
      setError(
        err instanceof BackendError ? (SAVE_ERRORS[err.code] ?? err.message) : 'Could not save.',
      );
    } finally {
      setPending(false);
    }
  };

  return (
    <span className="flex items-center gap-2">
      <button type="button" className="btn-ghost" disabled={pending} onClick={() => void save()}>
        {pending ? 'Saving…' : 'Save analysis'}
      </button>
      {error && (
        <span role="alert" className="text-xs text-classification-blunder">
          {error}
        </span>
      )}
    </span>
  );
}
