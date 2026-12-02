import { useAnalysisStore } from '@/state';
import { selectLastPlyAnalysis } from '@/state/selectors';
import { ClassificationBadge } from '@/shared/ui/ClassificationBadge';
import { CLASSIFICATION_STYLES } from '@/shared/theme/classificationStyles';

/** Classifications for which suggesting the engine move adds nothing. */
const NO_HINT = new Set(['best', 'brilliant', 'critical', 'theory']);

/** One-line verdict for the move that led to the current position (§2.4). */
export function MoveInsight() {
  const analysed = useAnalysisStore(selectLastPlyAnalysis);
  if (!analysed) return null;

  const { classification } = analysed.result;
  const style = CLASSIFICATION_STYLES[classification];
  const prefix = `${analysed.ply.moveNumber}${analysed.ply.color === 'w' ? '.' : '…'}`;

  return (
    <p className="flex flex-wrap items-center gap-2 text-sm" aria-live="polite">
      <ClassificationBadge classification={classification} size={20} />
      <span className="font-mono">
        {prefix}
        {analysed.ply.san}
      </span>
      <span style={{ color: style.color }} className="font-semibold">
        {style.label}
      </span>
      {!NO_HINT.has(classification) && (
        <span className="text-ink-400">
          · best was <span className="font-mono text-ink-200">{analysed.bestMoveSan}</span>
        </span>
      )}
      <span
        className="ml-auto tabular-nums text-ink-400"
        title={
          analysed.countsTowardAccuracy
            ? undefined
            : 'Book moves are excluded from the game accuracy (theoryMode: exclude)'
        }
      >
        {analysed.accuracy.toFixed(0)}% accuracy
        {!analysed.countsTowardAccuracy && ' (not counted)'}
      </span>
    </p>
  );
}
