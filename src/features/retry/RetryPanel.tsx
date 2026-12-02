import { uciLineToSan } from '@/domain';
import { useRetryStore, type RetryResult } from '@/state';
import { ClassificationBadge } from '@/shared/ui/ClassificationBadge';
import { CLASSIFICATION_STYLES } from '@/shared/theme/classificationStyles';

const RESULT_STYLE: Readonly<Record<RetryResult, string>> = {
  solved: 'bg-classification-best text-white',
  revealed: 'bg-classification-inaccuracy text-black',
  skipped: 'bg-white/20 text-ink-200',
};
const ANSWER_PV_PLIES = 6;

/** Retry mode panel: what to find, feedback on each attempt, hint / answer / next, progress. */
export function RetryPanel() {
  const items = useRetryStore((s) => s.items);
  const index = useRetryStore((s) => s.index);
  const phase = useRetryStore((s) => s.phase);
  const attempts = useRetryStore((s) => s.attempts);
  const results = useRetryStore((s) => s.results);
  const error = useRetryStore((s) => s.error);
  const hintLevel = useRetryStore((s) => s.hintLevel);
  const { hint, reveal, next, stop, goTo } = useRetryStore((s) => s.actions);
  const item = items.at(index);

  if (items.length === 0) {
    return (
      <div className="flex flex-col gap-3">
        <p className="text-sm text-ink-300">
          No Mistake or Blunder to retry for this side. Well played!
        </p>
        <button type="button" className="btn-ghost self-start" onClick={stop}>
          Back to the analysis
        </button>
      </div>
    );
  }

  const solvedCount = Object.values(results).filter((r) => r === 'solved').length;
  if (phase === 'finished' || !item) {
    return (
      <div className="flex flex-col gap-3" role="status">
        <h2 className="text-lg font-semibold">Retry complete</h2>
        <p className="text-sm text-ink-300">
          You found a good move in {solvedCount} of {items.length} positions.
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            className="btn-primary"
            onClick={() => {
              goTo(0);
            }}
          >
            Start again
          </button>
          <button type="button" className="btn-ghost" onClick={stop}>
            Back to the analysis
          </button>
        </div>
      </div>
    );
  }

  const side = item.color === 'w' ? 'White' : 'Black';
  const last = attempts.at(-1);
  const style = CLASSIFICATION_STYLES[item.classification];
  return (
    <div className="flex flex-col gap-4">
      <header className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold">Retry your mistakes</h2>
          <p className="text-xs text-ink-400">
            Position {index + 1} of {items.length} · {solvedCount} solved
          </p>
        </div>
        <button type="button" className="btn-ghost" onClick={stop}>
          Exit
        </button>
      </header>

      <p className="flex flex-wrap items-center gap-2 text-sm">
        <ClassificationBadge classification={item.classification} size={20} />
        In the game, {side} played{' '}
        <span className="font-mono">
          {item.moveNumber}
          {item.color === 'w' ? '.' : '…'}
          {item.playedSan}
        </span>
        <span style={{ color: style.color }} className="font-semibold">
          ({style.label})
        </span>
      </p>
      <p className="text-sm text-ink-200">
        Find a better move for {side}: drag a piece on the board.
      </p>

      <div aria-live="polite" className="min-h-[3rem] text-sm">
        {phase === 'evaluating' && <p className="text-ink-400">Checking your move…</p>}
        {error && <p className="text-classification-blunder">{error}</p>}
        {phase === 'solved' && last && (
          <p className="text-classification-best">
            ✓ {last.san} works ({CLASSIFICATION_STYLES[last.classification].label}
            {last.deltaWin > 0 ? `, −${last.deltaWin.toFixed(1)} % win chance` : ''}).
            {last.uci !== item.bestMoveUci && (
              <> The engine’s first choice was {item.bestMoveSan}.</>
            )}
          </p>
        )}
        {phase === 'playing' && last && !last.accepted && (
          <p className="text-classification-mistake">
            ✗ {last.san} is not good enough: {CLASSIFICATION_STYLES[last.classification].label} (−
            {last.deltaWin.toFixed(1)} % win chance). Try again.
          </p>
        )}
        {phase === 'revealed' && (
          <p className="text-ink-200">
            The engine plays <span className="font-mono font-semibold">{item.bestMoveSan}</span>:{' '}
            <span className="font-mono text-ink-300">
              {uciLineToSan(item.fenBefore, item.bestPv, ANSWER_PV_PLIES).join(' ')}
            </span>
          </p>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {phase === 'playing' && (
          <>
            <button type="button" className="btn-ghost" disabled={hintLevel > 0} onClick={hint}>
              {hintLevel > 0 ? 'Hint shown' : 'Hint'}
            </button>
            <button type="button" className="btn-ghost" onClick={reveal}>
              Show answer
            </button>
          </>
        )}
        <button
          type="button"
          className={phase === 'solved' || phase === 'revealed' ? 'btn-primary' : 'btn-ghost'}
          disabled={phase === 'evaluating'}
          onClick={next}
        >
          {index + 1 === items.length ? 'Finish' : phase === 'playing' ? 'Skip' : 'Next position'}
        </button>
      </div>

      <ol className="flex flex-wrap gap-1" aria-label="Retry progress">
        {items.map((entry, i) => {
          const result = results[entry.plyIndex];
          return (
            <li key={entry.plyIndex}>
              <button
                type="button"
                onClick={() => {
                  goTo(i);
                }}
                aria-current={i === index ? 'step' : undefined}
                title={`${entry.moveNumber}${entry.color === 'w' ? '.' : '…'}${entry.playedSan}${result ? ` · ${result}` : ''}`}
                className={`h-7 min-w-7 rounded px-1.5 font-mono text-xs ${result ? RESULT_STYLE[result] : 'bg-white/5 text-ink-300'} ${i === index ? 'ring-2 ring-accent' : ''}`}
              >
                {entry.moveNumber}
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
