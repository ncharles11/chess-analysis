import { sideToMove } from '@/domain';
import { useAnalysisStore } from '@/state';
import {
  selectCurrentEvaluation,
  selectCurrentFen,
  selectCurrentWhiteWin,
} from '@/state/selectors';
import { formatPositionEval } from '@/shared/lib/formatEval';

/**
 * Vertical eval bar (§2.4). Fill height = White Win% (not raw cp) so the bar
 * matches the accuracy model. The label (+1.4, M3, 1-0…) sits at the end of the
 * side that is better, like on lichess / chess.com.
 */
export function EvalBar() {
  const whiteWin = useAnalysisStore(selectCurrentWhiteWin);
  const evaluation = useAnalysisStore(selectCurrentEvaluation);
  const fen = useAnalysisStore(selectCurrentFen);
  const flipped = useAnalysisStore((s) => s.orientation === 'black');

  const label = evaluation ? formatPositionEval(evaluation, sideToMove(fen)) : null;
  const whiteBetter = whiteWin >= 50;
  // White's end of the bar is the bottom unless the board is flipped.
  const labelAtBottom = whiteBetter !== flipped;

  return (
    <div
      role="meter"
      aria-label="Evaluation"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(whiteWin)}
      aria-valuetext={label ?? 'Not analysed'}
      className={`relative flex w-7 shrink-0 overflow-hidden rounded-md bg-zinc-800 ring-1 ring-white/10 ${flipped ? 'flex-col' : 'flex-col-reverse'}`}
    >
      <div
        className="bg-zinc-100 transition-[height] duration-300 ease-out"
        style={{ height: `${whiteWin}%` }}
      />
      {label && (
        <span
          className={`pointer-events-none absolute inset-x-0 text-center font-mono text-[10px] font-semibold leading-none ${labelAtBottom ? 'bottom-1.5' : 'top-1.5'} ${whiteBetter ? 'text-zinc-900' : 'text-zinc-100'}`}
        >
          {label}
        </span>
      )}
    </div>
  );
}
