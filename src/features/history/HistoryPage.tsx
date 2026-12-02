import { useCallback, useEffect, useState } from 'react';
import {
  BackendError,
  type HistoryPage as HistoryPageData,
  type SavedGameSummary,
} from '@/application';
import { useContainer } from '@/di';
import type { Color } from '@/domain';
import { useSessionStore, useUiStore } from '@/state';
import { GlassPanel } from '@/shared/ui/GlassPanel';
import { useOpenSavedGame } from './useOpenSavedGame';

const PAGE_SIZE = 20;
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

const player = (name: string, rating: number | null) =>
  rating === null ? name : `${name} (${rating})`;

/** Signed-in user's analysed games, newest first, with "load more" keyset pagination. */
export function HistoryPage() {
  const { history } = useContainer();
  const status = useSessionStore((s) => s.status);
  const { signedOut } = useSessionStore((s) => s.actions);
  const { showPage } = useUiStore((s) => s.actions);
  const { open, openingId, error: openError } = useOpenSavedGame();
  const [items, setItems] = useState<SavedGameSummary[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  /** Applies a fetched page (appended after `after`, or replacing the list). */
  const applyPage = useCallback((page: HistoryPageData, after: string | null) => {
    setError(null);
    setItems((current) => (after ? [...current, ...page.items] : [...page.items]));
    setCursor(page.nextCursor);
    setTotal(page.total);
    setLoading(false);
  }, []);
  const applyError = useCallback(
    (err: unknown) => {
      if (err instanceof BackendError && err.code === 'unauthorized') signedOut();
      setError(err instanceof Error ? err.message : 'Could not load your history.');
      setLoading(false);
    },
    [signedOut],
  );

  useEffect(() => {
    if (status !== 'signed-in') return;
    const controller = new AbortController();
    history
      .list({ cursor: null, limit: PAGE_SIZE, signal: controller.signal })
      .then((page) => {
        applyPage(page, null);
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) applyError(err);
      });
    return () => {
      controller.abort();
    };
  }, [status, history, applyPage, applyError]);

  const loadMore = (after: string) => {
    setLoading(true);
    history
      .list({ cursor: after, limit: PAGE_SIZE })
      .then((page) => {
        applyPage(page, after);
      })
      .catch(applyError);
  };

  const remove = async (game: SavedGameSummary) => {
    if (!window.confirm(`Delete ${game.white} vs ${game.black} from your history?`)) return;
    try {
      await history.remove(game.id);
      setItems((current) => current.filter((g) => g.id !== game.id));
      setTotal((t) => t - 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete the game.');
    }
  };

  if (status !== 'signed-in') {
    return (
      <GlassPanel className="mx-auto max-w-3xl p-6">
        <p className="text-ink-300">Sign in to see your saved analyses.</p>
      </GlassPanel>
    );
  }

  return (
    <GlassPanel className="mx-auto flex max-w-4xl flex-col gap-4 p-4 lg:p-6" aria-label="History">
      <header className="flex items-center justify-between gap-3">
        <h1 className="text-lg font-semibold">
          Your analyses <span className="text-sm font-normal text-ink-400">({total})</span>
        </h1>
        <button
          type="button"
          className="btn-ghost"
          onClick={() => {
            showPage('analysis');
          }}
        >
          Back to analysis
        </button>
      </header>
      {(error ?? openError) && (
        <p role="alert" className="text-sm text-classification-blunder">
          {error ?? openError}
        </p>
      )}
      {!loading && items.length === 0 && !error && (
        <p className="text-sm text-ink-400">
          No saved analysis yet. Analyse a game, then press “Save analysis”.
        </p>
      )}
      <ul className="flex flex-col gap-2">
        {items.map((game) => (
          <li
            key={game.id}
            className="flex flex-col gap-2 rounded-lg border border-white/5 bg-white/[0.03] p-3 sm:flex-row sm:items-center"
          >
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">
                {player(game.white, game.whiteRating)} <span className="text-ink-400">vs</span>{' '}
                {player(game.black, game.blackRating)}
                <span className="ml-2 font-mono text-sm text-ink-300">{game.result}</span>
              </p>
              <p className="truncate text-xs text-ink-400">
                {game.openingEco && (
                  <span className="font-mono text-classification-theory">{game.openingEco} </span>
                )}
                {game.openingName ?? 'Unknown opening'} · {game.plyCount} plies · depth {game.depth}{' '}
                · {dateFormat.format(game.createdAt)}
              </p>
            </div>
            <p
              className="font-mono text-sm tabular-nums text-ink-200"
              title="Accuracy White / Black"
            >
              {game.accuracyWhite.toFixed(1)}% / {game.accuracyBlack.toFixed(1)}%
            </p>
            <div className="flex flex-wrap gap-1">
              <button
                type="button"
                className="btn-primary"
                disabled={openingId !== null}
                onClick={() => void open(game.id)}
              >
                {openingId === game.id ? 'Opening…' : 'Open'}
              </button>
              <RetryMenu
                disabled={openingId !== null}
                onRetry={(scope) => void open(game.id, scope)}
              />
              <button
                type="button"
                className="btn-ghost text-classification-blunder"
                onClick={() => void remove(game)}
                aria-label={`Delete ${game.white} vs ${game.black}`}
              >
                Delete
              </button>
            </div>
          </li>
        ))}
      </ul>
      {loading && <p className="text-sm text-ink-400">Loading…</p>}
      {cursor && !loading && (
        <button
          type="button"
          className="btn-ghost self-center"
          onClick={() => {
            loadMore(cursor);
          }}
        >
          Load more
        </button>
      )}
    </GlassPanel>
  );
}

function RetryMenu({
  disabled,
  onRetry,
}: {
  disabled: boolean;
  onRetry: (scope: Color | 'both') => void;
}) {
  return (
    <select
      aria-label="Retry mistakes"
      disabled={disabled}
      value=""
      onChange={(e) => {
        const value = e.target.value;
        if (value === 'w' || value === 'b' || value === 'both') onRetry(value);
      }}
      className="rounded-md border border-white/10 bg-black/30 px-2 py-1 text-sm text-ink-100"
    >
      <option value="">Retry mistakes…</option>
      <option value="w">as White</option>
      <option value="b">as Black</option>
      <option value="both">both sides</option>
    </select>
  );
}
