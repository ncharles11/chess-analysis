import type { Classification, Color, GameAnalysis, GameRecord, PlayerInfo } from '@/domain';
import { CLASSIFICATION_STYLES } from '@/shared/theme/classificationStyles';
import { clocksAt, formatClock } from './broadcastMoments';

/**
 * Everything the broadcast HUD shows at a cursor. Built once and drawn twice: as DOM over the
 * live canvas, and painted onto recorded clips (so exported videos keep the overlay).
 */
export interface OverlayPlayer {
  readonly name: string;
  readonly title: string | null;
  readonly rating: number | null;
  readonly clock: string | null;
  /** Low on time: the clock turns red (under LOW_CLOCK_MS). */
  readonly lowClock: boolean;
}

export interface OverlayMove {
  readonly cursor: number;
  readonly label: string;
  readonly classification: Classification | null;
}

export interface BroadcastOverlayData {
  readonly white: OverlayPlayer;
  readonly black: OverlayPlayer;
  readonly toMove: Color;
  /** White's win chance at the cursor (0–100), or null before analysis. */
  readonly whiteWin: number | null;
  /** The plies around the cursor, oldest first (the last one is the current move). */
  readonly moves: readonly OverlayMove[];
  readonly current: OverlayMove | null;
  readonly result: string | null;
}

const LOW_CLOCK_MS = 30_000;
const MOVE_STRIP_LENGTH = 8;

function overlayPlayer(player: PlayerInfo, clockMs: number | null): OverlayPlayer {
  return {
    name: player.name,
    title: player.title,
    rating: player.rating,
    clock: clockMs === null ? null : formatClock(clockMs),
    lowClock: clockMs !== null && clockMs < LOW_CLOCK_MS,
  };
}

export function buildOverlayData(
  game: GameRecord,
  analysis: GameAnalysis | null,
  cursor: number,
): BroadcastOverlayData {
  const clocks = clocksAt(game, cursor);
  const moves = game.plies
    .slice(Math.max(0, cursor - MOVE_STRIP_LENGTH), cursor)
    .map<OverlayMove>((ply) => ({
      cursor: ply.index + 1,
      label: `${ply.moveNumber}${ply.color === 'w' ? '.' : '…'}${ply.san}`,
      classification: analysis?.plies[ply.index]?.result.classification ?? null,
    }));
  const lastFen = game.plies[cursor - 1]?.fenAfter ?? game.initialFen;
  return {
    white: overlayPlayer(game.white, clocks.w),
    black: overlayPlayer(game.black, clocks.b),
    toMove: lastFen.split(' ')[1] === 'b' ? 'b' : 'w',
    whiteWin: analysis ? (analysis.whiteWinCurve[cursor] ?? null) : null,
    moves,
    current: moves.at(-1) ?? null,
    result: cursor === game.plies.length && game.result !== '*' ? game.result : null,
  };
}

export const playerHeadline = (p: OverlayPlayer): string =>
  [p.title, p.name, p.rating === null ? null : `(${p.rating})`].filter((x) => x !== null).join(' ');

/* ---------- Canvas painter (recorded clips) ---------- */

const FONT = 'Inter, ui-sans-serif, system-ui, sans-serif';
const MONO = 'ui-monospace, SFMono-Regular, Menlo, monospace';
const GLASS_FILL = 'rgba(14,17,24,0.62)';
const GLASS_STROKE = 'rgba(255,255,255,0.14)';
const TEXT = '#e6e9ef';
const MUTED = '#8b95a7';
const LOW_CLOCK = '#ff6b6b';

function roundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = GLASS_FILL;
  ctx.fill();
  ctx.strokeStyle = GLASS_STROKE;
  ctx.lineWidth = 1;
  ctx.stroke();
}

function paintPlayer(
  ctx: CanvasRenderingContext2D,
  player: OverlayPlayer,
  color: Color,
  active: boolean,
  box: { x: number; y: number; w: number; h: number },
  unit: number,
) {
  roundedRect(ctx, box.x, box.y, box.w, box.h, unit * 0.6);
  // Side chip
  ctx.fillStyle = color === 'w' ? '#f2efe8' : '#15171c';
  ctx.strokeStyle = active ? '#81B64C' : 'rgba(255,255,255,0.3)';
  ctx.lineWidth = active ? unit * 0.18 : 1;
  ctx.beginPath();
  ctx.arc(box.x + unit * 1.1, box.y + box.h / 2, unit * 0.45, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = TEXT;
  ctx.font = `600 ${unit * 0.85}px ${FONT}`;
  const textX = box.x + unit * 2;
  const clockWidth = player.clock ? unit * 4.4 : 0;
  ctx.fillText(
    playerHeadline(player),
    textX,
    box.y + box.h / 2,
    box.w - (textX - box.x) - clockWidth - unit,
  );
  if (player.clock) {
    ctx.textAlign = 'right';
    ctx.font = `600 ${unit * 0.95}px ${MONO}`;
    ctx.fillStyle = player.lowClock ? LOW_CLOCK : active ? TEXT : MUTED;
    ctx.fillText(player.clock, box.x + box.w - unit * 0.8, box.y + box.h / 2);
  }
}

/** Paints the HUD over a frame of `width` × `height` (the 3D canvas already drawn below). */
export function paintBroadcastOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  data: BroadcastOverlayData,
): void {
  const unit = Math.max(10, Math.round(Math.min(width, height) / 40));
  const margin = unit;
  const cardW = Math.min(width * 0.42, unit * 22);
  const cardH = unit * 2.4;
  paintPlayer(
    ctx,
    data.white,
    'w',
    data.toMove === 'w' && !data.result,
    { x: margin, y: margin, w: cardW, h: cardH },
    unit,
  );
  paintPlayer(
    ctx,
    data.black,
    'b',
    data.toMove === 'b' && !data.result,
    { x: width - margin - cardW, y: margin, w: cardW, h: cardH },
    unit,
  );

  // Horizontal eval bar under the player cards: White's share from the left.
  if (data.whiteWin !== null) {
    const barY = margin + cardH + unit * 0.5;
    const barW = width - margin * 2;
    const barH = unit * 0.45;
    ctx.fillStyle = '#15171c';
    ctx.beginPath();
    ctx.roundRect(margin, barY, barW, barH, barH / 2);
    ctx.fill();
    ctx.fillStyle = '#f2efe8';
    ctx.beginPath();
    ctx.roundRect(margin, barY, (barW * data.whiteWin) / 100, barH, barH / 2);
    ctx.fill();
  }

  // Lower third: the current move with its classification.
  if (data.current) {
    const style = data.current.classification
      ? CLASSIFICATION_STYLES[data.current.classification]
      : null;
    const text = style
      ? `${data.current.label}  ${style.symbol}  ${style.label}`
      : data.current.label;
    ctx.font = `600 ${unit * 1.1}px ${FONT}`;
    const w = ctx.measureText(text).width + unit * 2.4;
    const h = unit * 2.4;
    const x = (width - w) / 2;
    const y = height - margin - h;
    roundedRect(ctx, x, y, w, h, unit * 0.6);
    if (style) {
      ctx.fillStyle = style.color;
      ctx.fillRect(x + unit * 0.5, y + unit * 0.5, unit * 0.3, h - unit);
    }
    ctx.fillStyle = TEXT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, width / 2 + unit * 0.3, y + h / 2);
  }
  if (data.result) {
    ctx.font = `700 ${unit * 1.6}px ${FONT}`;
    ctx.fillStyle = TEXT;
    ctx.textAlign = 'center';
    ctx.fillText(data.result, width / 2, margin + cardH / 2);
  }
}
