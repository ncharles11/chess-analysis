import { useMemo } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
} from 'recharts';
import type { GameAnalysis } from '@/domain';
import { useAnalysisActions, useAnalysisStore } from '@/state';
import { CLASSIFICATION_STYLES } from '@/shared/theme/classificationStyles';
import {
  NOTABLE_CLASSIFICATIONS,
  buildEvalGraphData,
  toPositionIndex,
  type EvalGraphPoint,
} from './evalGraphData';

const GRAPH_HEIGHT = 140;
/** Dot radii: ≥ 8 px markers for the notable moments, smaller for routine moves. */
const NOTABLE_DOT_RADIUS = 5;
const ROUTINE_DOT_RADIUS = 3;
/** Ring in the panel surface colour so overlapping dots stay distinct. */
const DOT_RING = '#151823';
const CURVE_STROKE = '#d7dbe4';
const WHITE_AREA = 'rgb(242 244 248 / 0.22)';
const GRID = 'rgb(255 255 255 / 0.06)';
const CURSOR = '#5c8bb0';

interface DotProps {
  readonly cx?: number;
  readonly cy?: number;
  readonly payload?: EvalGraphPoint;
}

/** Coloured dot per classified move, in the exact §2.2 category colour. */
function MoveDot({ cx, cy, payload }: DotProps) {
  if (cx === undefined || cy === undefined || !payload?.classification) return null;
  const notable = NOTABLE_CLASSIFICATIONS.has(payload.classification);
  return (
    <circle
      cx={cx}
      cy={cy}
      r={notable ? NOTABLE_DOT_RADIUS : ROUTINE_DOT_RADIUS}
      fill={CLASSIFICATION_STYLES[payload.classification].color}
      stroke={DOT_RING}
      strokeWidth={2}
    />
  );
}

/** Tooltip: the move, its category in words (never colour alone) and White's Win%. */
function GraphTooltip({ active, payload }: TooltipContentProps) {
  const point = payload[0]?.payload as EvalGraphPoint | undefined;
  if (!active || !point) return null;
  const style = point.classification ? CLASSIFICATION_STYLES[point.classification] : null;
  return (
    <div className="glass-hud px-2.5 py-1.5 text-xs text-ink-100">
      <div>{point.moveLabel ?? 'Initial position'}</div>
      {style && (
        <div className="flex items-center gap-1.5 text-ink-200">
          <span
            aria-hidden
            className="inline-block h-2 w-2 rounded-full"
            style={{ backgroundColor: style.color }}
          />
          {style.label}
        </div>
      )}
      <div className="tabular-nums text-ink-300">White {point.whiteWin.toFixed(0)}%</div>
    </div>
  );
}

/**
 * §2.4 evaluation graph: White's Win% over the game (same model as the eval bar and the
 * accuracy), one dot per classified move, the cursor as a vertical line. Clicking anywhere
 * jumps to the nearest position; the move list stays the keyboard path.
 */
export function EvalGraph({ analysis }: { analysis: GameAnalysis }) {
  const cursor = useAnalysisStore((s) => s.cursor);
  const { goTo } = useAnalysisActions();
  const data = useMemo(() => buildEvalGraphData(analysis), [analysis]);

  return (
    <figure className="flex flex-col gap-1" aria-label="Evaluation graph">
      <figcaption className="sr-only">
        White&apos;s winning chances after each move. Click the graph to jump to a position.
      </figcaption>
      <div className="cursor-pointer" style={{ height: GRAPH_HEIGHT }}>
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart
            data={data}
            margin={{ top: 6, right: 6, bottom: 0, left: 6 }}
            onClick={(state) => {
              const index = toPositionIndex(state.activeTooltipIndex, data.length);
              if (index !== null) goTo(index);
            }}
          >
            <CartesianGrid stroke={GRID} vertical={false} />
            <XAxis dataKey="index" hide />
            <YAxis domain={[0, 100]} ticks={[0, 50, 100]} hide />
            <ReferenceLine y={50} stroke="rgb(255 255 255 / 0.18)" />
            <Tooltip
              content={GraphTooltip}
              cursor={{ stroke: 'rgb(255 255 255 / 0.35)', strokeWidth: 1 }}
              isAnimationActive={false}
            />
            <Area
              type="monotone"
              dataKey="whiteWin"
              baseValue={0}
              stroke={CURVE_STROKE}
              strokeWidth={2}
              fill={WHITE_AREA}
              dot={MoveDot}
              activeDot={{ r: 6, stroke: DOT_RING, strokeWidth: 2 }}
              isAnimationActive={false}
            />
            <ReferenceLine x={cursor} stroke={CURSOR} strokeWidth={2} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </figure>
  );
}
