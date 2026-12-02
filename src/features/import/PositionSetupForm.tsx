import { useId, useState, type SyntheticEvent } from 'react';
import { createManualGame } from '@/domain';
import { useAnalysisActions } from '@/state';

/**
 * §2.1 Manual entry: start from the standard position or a custom FEN, then play the moves
 * on the board (drag and drop). The game can be analysed at any point.
 */
export function PositionSetupForm() {
  const { loadGame } = useAnalysisActions();
  const [fen, setFen] = useState('');
  const [error, setError] = useState<string | null>(null);
  const inputId = useId();

  const start = (customFen?: string) => {
    try {
      loadGame(createManualGame(customFen));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid FEN');
    }
  };

  const onSubmit = (e: SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    start(fen);
  };

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3" aria-label="Set up a position">
      <p className="text-sm text-ink-300">
        Play the moves yourself by dragging the pieces on the board, then analyse the game. You can
        also simply start moving pieces on the empty-state board.
      </p>
      <button
        type="button"
        className="btn-ghost self-start ring-1 ring-white/10"
        onClick={() => {
          start();
        }}
      >
        Start from the initial position
      </button>
      <label htmlFor={inputId} className="text-sm font-medium text-ink-300">
        …or from a custom FEN
      </label>
      <div className="flex gap-2">
        <input
          id={inputId}
          value={fen}
          onChange={(e) => {
            setFen(e.target.value);
          }}
          spellCheck={false}
          autoComplete="off"
          placeholder="rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1"
          className="min-w-0 flex-1 rounded-lg border border-white/10 bg-black/30 px-3 py-1.5 font-mono text-xs text-ink-100 outline-none focus:ring-2 focus:ring-accent"
        />
        <button type="submit" className="btn-primary shrink-0" disabled={fen.trim().length === 0}>
          Set up
        </button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-classification-blunder">
          {error}
        </p>
      )}
    </form>
  );
}
