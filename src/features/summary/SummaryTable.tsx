import { CLASSIFICATIONS, type GameAnalysis, type PlayerInfo } from '@/domain';
import { ClassificationBadge } from '@/shared/ui/ClassificationBadge';
import { CLASSIFICATION_STYLES } from '@/shared/theme/classificationStyles';

export interface SummaryTableProps {
  readonly white: PlayerInfo;
  readonly black: PlayerInfo;
  readonly summary: GameAnalysis['summary'];
}

/** §2.4 comparative summary: accuracy + count of all 9 categories, side by side. */
export function SummaryTable({ white, black, summary }: SummaryTableProps) {
  return (
    <table className="w-full border-separate border-spacing-y-1 text-sm">
      <thead>
        <tr className="text-ink-300">
          <th scope="col" className="text-left font-medium">
            {white.name}
          </th>
          <th scope="col" className="sr-only">
            Category
          </th>
          <th scope="col" className="text-right font-medium">
            {black.name}
          </th>
        </tr>
      </thead>
      <tbody>
        <tr className="text-2xl font-semibold tabular-nums">
          <td>{summary.w.accuracy.toFixed(1)}</td>
          <td className="text-center text-xs font-normal uppercase tracking-wider text-ink-400">
            Accuracy
          </td>
          <td className="text-right">{summary.b.accuracy.toFixed(1)}</td>
        </tr>
        {CLASSIFICATIONS.map((c) => (
          <tr key={c} style={{ color: CLASSIFICATION_STYLES[c].color }}>
            <td className="tabular-nums">{summary.w.counts[c]}</td>
            <td>
              <span className="flex items-center justify-center gap-2 text-ink-200">
                <ClassificationBadge classification={c} size={18} />
                {CLASSIFICATION_STYLES[c].label}
              </span>
            </td>
            <td className="text-right tabular-nums">{summary.b.counts[c]}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
