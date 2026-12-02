import {
  CLASSIFICATIONS,
  type Classification,
  type DetectedOpening,
  type GameAnalysis,
  type GameRecord,
  type PlayerInfo,
} from '@/domain';
import { CLASSIFICATION_STYLES } from '@/shared/theme/classificationStyles';

/** Open Graph size: renders well when pasted into chats and social posts. */
export const REPORT_WIDTH = 1200;
export const REPORT_HEIGHT = 630;

export interface ReportPlayer {
  readonly label: string;
  readonly accuracy: string;
  readonly counts: Readonly<Record<Classification, number>>;
}

/** Everything the card shows, already formatted: drawing does no business logic. */
export interface ReportCardModel {
  readonly white: ReportPlayer;
  readonly black: ReportPlayer;
  readonly result: string;
  readonly opening: string | null;
  readonly event: string | null;
  readonly whiteWinCurve: readonly number[];
  readonly fileName: string;
}

const playerLabel = ({ title, name, rating }: PlayerInfo): string =>
  [title, name, rating === null ? null : `(${rating})`].filter((p) => p !== null).join(' ');

/** Lowercase, dash-separated, ASCII-only: safe on every file system. */
const slug = (text: string): string =>
  text
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, '-')
    .slice(0, 40) || 'player';

export function buildReportCardModel(
  game: GameRecord,
  analysis: GameAnalysis,
  opening: DetectedOpening | null,
): ReportCardModel {
  const event = game.headers['Event'];
  return {
    white: {
      label: playerLabel(game.white),
      accuracy: analysis.summary.w.accuracy.toFixed(1),
      counts: analysis.summary.w.counts,
    },
    black: {
      label: playerLabel(game.black),
      accuracy: analysis.summary.b.accuracy.toFixed(1),
      counts: analysis.summary.b.counts,
    },
    result: game.result,
    opening: opening ? `${opening.eco} · ${opening.name}` : null,
    event: event && event !== '?' ? event : null,
    whiteWinCurve: analysis.whiteWinCurve,
    fileName: `review-${slug(game.white.name)}-vs-${slug(game.black.name)}.png`,
  };
}

// ── Drawing ───────────────────────────────────────────────────────────────────
const FONT = 'Inter, ui-sans-serif, system-ui, sans-serif';
const INK = '#f2f4f8';
const INK_MUTED = '#a9b0bf';
const INK_FAINT = '#7b8396';
const PAD = 56;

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
}

/** Shortens text with an ellipsis to fit `maxWidth`. */
function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let cut = text;
  while (cut.length > 1 && ctx.measureText(`${cut}…`).width > maxWidth) cut = cut.slice(0, -1);
  return `${cut}…`;
}

function drawCurve(
  ctx: CanvasRenderingContext2D,
  curve: readonly number[],
  x: number,
  y: number,
  w: number,
  h: number,
) {
  roundedRect(ctx, x, y, w, h, 12);
  ctx.fillStyle = '#0b0d13';
  ctx.fill();
  if (curve.length < 2) return;
  const px = (i: number) => x + (i / (curve.length - 1)) * w;
  const py = (v: number) => y + h - (v / 100) * h;
  ctx.save();
  roundedRect(ctx, x, y, w, h, 12);
  ctx.clip();
  ctx.beginPath();
  ctx.moveTo(x, y + h);
  curve.forEach((v, i) => ctx.lineTo(px(i), py(v)));
  ctx.lineTo(x + w, y + h);
  ctx.closePath();
  ctx.fillStyle = 'rgba(242,244,248,0.85)';
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.beginPath();
  ctx.moveTo(x, y + h / 2);
  ctx.lineTo(x + w, y + h / 2);
  ctx.stroke();
}

/** Paints the summary card (§5 item 2 "shareable report image") on a 1200×630 canvas context. */
export function drawReportCard(ctx: CanvasRenderingContext2D, model: ReportCardModel): void {
  const W = REPORT_WIDTH;
  const H = REPORT_HEIGHT;
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#0d0f15');
  bg.addColorStop(1, '#07080c');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W * 0.2, -60, 20, W * 0.2, -60, 700);
  glow.addColorStop(0, 'rgba(92,139,176,0.28)');
  glow.addColorStop(1, 'rgba(92,139,176,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  ctx.textBaseline = 'alphabetic';
  // Header
  ctx.fillStyle = INK_FAINT;
  ctx.font = `600 18px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText('GAME REVIEW', PAD, PAD + 4);
  ctx.textAlign = 'right';
  ctx.fillText(
    fitText(ctx, [model.event, model.result].filter(Boolean).join(' · '), 520),
    W - PAD,
    PAD + 4,
  );
  if (model.opening) {
    ctx.textAlign = 'left';
    ctx.fillStyle = INK_MUTED;
    ctx.font = `500 22px ${FONT}`;
    ctx.fillText(fitText(ctx, model.opening, W - 2 * PAD), PAD, PAD + 40);
  }

  // Players and accuracy
  const top = PAD + 92;
  const column = (player: ReportPlayer, align: 'left' | 'right') => {
    const x = align === 'left' ? PAD : W - PAD;
    ctx.textAlign = align;
    ctx.fillStyle = INK;
    ctx.font = `600 26px ${FONT}`;
    ctx.fillText(fitText(ctx, player.label, 380), x, top);
    ctx.font = `700 72px ${FONT}`;
    ctx.fillText(player.accuracy, x, top + 78);
    ctx.fillStyle = INK_FAINT;
    ctx.font = `500 16px ${FONT}`;
    ctx.fillText('ACCURACY', x, top + 104);
  };
  column(model.white, 'left');
  column(model.black, 'right');

  // Category table, centred: white count · badge + label · black count
  const rowH = 25;
  const tableTop = top + 152;
  const cx = W / 2;
  CLASSIFICATIONS.forEach((c, i) => {
    const y = tableTop + i * rowH;
    const style = CLASSIFICATION_STYLES[c];
    ctx.font = `600 19px ${FONT}`;
    ctx.fillStyle = style.color;
    ctx.textAlign = 'right';
    ctx.fillText(String(model.white.counts[c]), cx - 130, y);
    ctx.textAlign = 'left';
    ctx.fillText(String(model.black.counts[c]), cx + 130, y);
    ctx.beginPath();
    ctx.arc(cx - 78, y - 7, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 10px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText(style.symbol, cx - 78, y - 3);
    ctx.fillStyle = INK_MUTED;
    ctx.font = `500 17px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText(style.label, cx - 60, y);
  });

  // Advantage curve: a full-width band under the table
  const curveTop = tableTop + CLASSIFICATIONS.length * rowH + 4;
  const curveH = H - curveTop - PAD;
  ctx.fillStyle = INK_FAINT;
  ctx.font = `500 13px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText('WHITE WIN %', PAD, curveTop - 8);
  drawCurve(ctx, model.whiteWinCurve, PAD, curveTop, W - 2 * PAD, curveH);

  // Footer
  ctx.fillStyle = INK_FAINT;
  ctx.font = `500 14px ${FONT}`;
  ctx.textAlign = 'right';
  ctx.fillText('Analysed in the browser with Stockfish 19', W - PAD, H - PAD / 2 + 4);
}
