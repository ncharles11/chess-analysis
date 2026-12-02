import { useEffect, useId, useRef, useState, type SyntheticEvent } from 'react';
import {
  GAME_PROVIDER_LABELS,
  GameSourceError,
  type GameProvider,
  type RemoteGameSummary,
} from '@/application';
import { useContainer } from '@/di';
import { useAnalysisActions } from '@/state';

type ListState =
  | { readonly kind: 'idle' }
  | { readonly kind: 'loading' }
  | {
      readonly kind: 'loaded';
      readonly username: string;
      readonly games: readonly RemoteGameSummary[];
    }
  | { readonly kind: 'error'; readonly message: string };

const DATE_FORMAT = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

const PLACEHOLDER: Readonly<Record<GameProvider, string>> = {
  lichess: 'Lichess username',
  chesscom: 'Chess.com username',
};

/** User-facing text for a failed listing; the adapter messages are already actionable. */
function errorMessage(error: unknown): string {
  if (error instanceof GameSourceError) return error.message;
  return error instanceof Error ? error.message : 'Could not load the games';
}

const player = (name: string, rating: number | null) =>
  rating === null ? name : `${name} (${rating})`;

/**
 * §2.1 External API import: list a user's recent games on Lichess or Chess.com, then load the
 * picked game and start its analysis right away.
 */
export function RemoteGamesImport({ provider }: { provider: GameProvider }) {
  const { listRecentGames, importRemoteGame } = useContainer();
  const { loadGame } = useAnalysisActions();
  const [username, setUsername] = useState('');
  const [state, setState] = useState<ListState>({ kind: 'idle' });
  const controllerRef = useRef<AbortController | null>(null);
  const inputId = useId();

  // Cancel an in-flight listing when the tab changes or the panel unmounts.
  useEffect(() => () => controllerRef.current?.abort(), [provider]);

  const search = async (e: SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    setState({ kind: 'loading' });
    try {
      const games = await listRecentGames(provider, username, { signal: controller.signal });
      setState({ kind: 'loaded', username: username.trim(), games });
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      setState({ kind: 'error', message: errorMessage(error) });
    }
  };

  const pick = (summary: RemoteGameSummary) => {
    try {
      loadGame(importRemoteGame(summary), { autoAnalyze: true });
    } catch (error) {
      setState({
        kind: 'error',
        message: `This game could not be read: ${error instanceof Error ? error.message : 'invalid PGN'}`,
      });
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <form
        onSubmit={(e) => void search(e)}
        className="flex gap-2"
        aria-label={`Find ${GAME_PROVIDER_LABELS[provider]} games`}
      >
        <label htmlFor={inputId} className="sr-only">
          {PLACEHOLDER[provider]}
        </label>
        <input
          id={inputId}
          value={username}
          onChange={(e) => {
            setUsername(e.target.value);
          }}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          placeholder={PLACEHOLDER[provider]}
          className="min-w-0 flex-1 rounded-lg border border-white/10 bg-black/30 px-3 py-1.5 text-sm text-ink-100 outline-none focus:ring-2 focus:ring-accent"
        />
        <button
          type="submit"
          className="btn-primary shrink-0"
          disabled={username.trim().length === 0 || state.kind === 'loading'}
        >
          {state.kind === 'loading' ? 'Loading…' : 'Find games'}
        </button>
      </form>

      {state.kind === 'error' && (
        <p role="alert" className="text-sm text-classification-blunder">
          {state.message}
        </p>
      )}
      {state.kind === 'loaded' && state.games.length === 0 && (
        <p className="text-sm text-ink-400">
          No standard game found for {state.username} on {GAME_PROVIDER_LABELS[provider]}.
        </p>
      )}
      {state.kind === 'loaded' && state.games.length > 0 && (
        <ul
          aria-label={`Recent games of ${state.username}`}
          className="flex max-h-80 flex-col gap-1 overflow-y-auto pr-1"
        >
          {state.games.map((game) => (
            <li key={game.id}>
              <button
                type="button"
                onClick={() => {
                  pick(game);
                }}
                className="flex w-full flex-col gap-0.5 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-white/10 focus-visible:bg-white/10"
              >
                <span className="truncate text-ink-100">
                  {player(game.white, game.whiteRating)} <span className="text-ink-400">vs</span>{' '}
                  {player(game.black, game.blackRating)}
                </span>
                <span className="text-xs tabular-nums text-ink-400">
                  {game.result} · {game.timeControl} {game.speed} ·{' '}
                  {DATE_FORMAT.format(game.playedAt)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-ink-400">
        Public games only. Your browser contacts {GAME_PROVIDER_LABELS[provider]} directly; nothing
        else is sent.
      </p>
    </div>
  );
}
