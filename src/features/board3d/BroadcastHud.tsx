import type { Color } from '@/domain';
import { useAnalysisActions } from '@/state';
import { ClassificationBadge } from '@/shared/ui/ClassificationBadge';
import { CLASSIFICATION_STYLES } from '@/shared/theme/classificationStyles';
import { playerHeadline, type BroadcastOverlayData, type OverlayPlayer } from './broadcastOverlay';

function PlayerCard({
  player,
  color,
  active,
}: {
  player: OverlayPlayer;
  color: Color;
  active: boolean;
}) {
  return (
    <div
      className={`glass-hud flex min-w-0 items-center gap-2 px-3 py-1.5 ${active ? 'ring-1 ring-classification-best/70' : ''}`}
    >
      <span
        aria-hidden
        className={`h-3 w-3 shrink-0 rounded-full border border-white/40 ${color === 'w' ? 'bg-[#f2efe8]' : 'bg-[#15171c]'}`}
      />
      <span className="truncate text-xs font-semibold text-ink-100 sm:text-sm">
        {playerHeadline(player)}
      </span>
      {player.clock && (
        <span
          className={`ml-auto font-mono text-xs tabular-nums sm:text-sm ${player.lowClock ? 'text-[#ff6b6b]' : active ? 'text-ink-100' : 'text-ink-400'}`}
          aria-label={`${color === 'w' ? 'White' : 'Black'} clock`}
        >
          {player.clock}
        </span>
      )}
    </div>
  );
}

/**
 * Floating Liquid Glass HUD over the 3D board (§2.5): players with titles, ratings and %clk
 * clocks, a thin evaluation bar, and the move list synced with the cursor (click to jump).
 */
export function BroadcastHud({ data }: { data: BroadcastOverlayData }) {
  const { goTo } = useAnalysisActions();
  const current = data.current;
  return (
    <div className="pointer-events-none absolute inset-x-2 top-2 flex flex-col gap-1.5">
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
        <PlayerCard player={data.white} color="w" active={data.toMove === 'w' && !data.result} />
        <span className="glass-hud px-2 py-1 font-mono text-xs font-semibold text-ink-100">
          {data.result ?? 'vs'}
        </span>
        <PlayerCard player={data.black} color="b" active={data.toMove === 'b' && !data.result} />
      </div>
      {data.whiteWin !== null && (
        <div
          className="h-1.5 overflow-hidden rounded-full bg-[#15171c] ring-1 ring-white/10"
          role="meter"
          aria-label="White win chance"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(data.whiteWin)}
        >
          <div
            className="h-full bg-[#f2efe8] transition-[width] duration-500"
            style={{ width: `${data.whiteWin}%` }}
          />
        </div>
      )}
      <ol
        className="pointer-events-auto flex gap-1 self-center overflow-hidden"
        aria-label="Recent moves"
      >
        {data.moves.map((move) => {
          const style = move.classification ? CLASSIFICATION_STYLES[move.classification] : null;
          const isCurrent = move.cursor === current?.cursor;
          return (
            <li key={move.cursor}>
              <button
                type="button"
                onClick={() => {
                  goTo(move.cursor);
                }}
                className={`glass-hud flex items-center gap-1 px-1.5 py-0.5 font-mono text-[11px] ${isCurrent ? 'text-ink-100 ring-1 ring-white/40' : 'text-ink-300 opacity-80'}`}
                style={style ? { borderBottom: `2px solid ${style.color}` } : undefined}
                aria-current={isCurrent ? 'step' : undefined}
              >
                {isCurrent && move.classification && (
                  <ClassificationBadge classification={move.classification} size={14} />
                )}
                {move.label}
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
