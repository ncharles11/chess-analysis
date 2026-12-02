import { Chess } from 'chess.js';
import type { Classification, Color, Fen, GameRecord, Square, TrackedPiece } from '@/domain';
import { squareToWorld } from './boardGeometry';

/** Pure helpers of the broadcast mode (§2.5): what happened at a cursor, clocks, camera shots. */

/** Pieces on the board before the ply that led to `cursor` and gone after it (captures). */
export function capturedAt(
  frames: readonly (readonly TrackedPiece[])[],
  cursor: number,
): TrackedPiece[] {
  if (cursor <= 0) return [];
  const before = frames[cursor - 1] ?? [];
  const after = new Set((frames[cursor] ?? []).map((p) => p.id));
  return before.filter((p) => !after.has(p.id));
}

export type GameEndKind = 'checkmate' | 'resignation';

export interface GameEnd {
  readonly kind: GameEndKind;
  /** The side whose king topples. */
  readonly loser: Color;
}

/**
 * How the game ended at the final position: checkmate on the board, or a decisive result
 * without mate (resignation, time, or adjudication: the king topples all the same). Null
 * before the last move and for draws or unfinished games.
 */
export function gameEndAt(game: GameRecord, cursor: number): GameEnd | null {
  if (cursor !== game.plies.length) return null;
  const fen = game.plies.at(-1)?.fenAfter ?? game.initialFen;
  const chess = new Chess(fen);
  if (chess.isCheckmate()) return { kind: 'checkmate', loser: chess.turn() };
  if (game.result === '1-0') return { kind: 'resignation', loser: 'b' };
  if (game.result === '0-1') return { kind: 'resignation', loser: 'w' };
  return null;
}

/** Square of the side to move's king when it is in check, else null. */
export function checkedKingSquare(fen: Fen): Square | null {
  const chess = new Chess(fen);
  if (!chess.inCheck()) return null;
  const turn = chess.turn();
  for (const row of chess.board()) {
    for (const cell of row) {
      if (cell && cell.type === 'k' && cell.color === turn) return cell.square;
    }
  }
  return null;
}

/** Moments that deserve a camera move and a highlight, highest priority first. */
export type DramaticMoment = 'checkmate' | 'brilliant' | 'critical' | 'blunder' | 'check';

export function dramaticMomentOf(
  classification: Classification | undefined,
  fenAfter: Fen,
): DramaticMoment | null {
  const chess = new Chess(fenAfter);
  if (chess.isCheckmate()) return 'checkmate';
  if (
    classification === 'brilliant' ||
    classification === 'critical' ||
    classification === 'blunder'
  ) {
    return classification;
  }
  return chess.inCheck() ? 'check' : null;
}

/** Remaining clock of each side at a cursor, from PGN `[%clk]`; null when unknown. */
export interface Clocks {
  readonly w: number | null;
  readonly b: number | null;
}

const MS_PER_SECOND = 1000;

/** Base time of a `TimeControl` header ("180+2", "600"), in ms; null for "-", "?" or daily. */
export function initialClockMs(timeControl: string | undefined): number | null {
  const match = /^(\d+)(?:\+\d+)?$/.exec(timeControl?.trim() ?? '');
  return match ? Number(match[1]) * MS_PER_SECOND : null;
}

export function clocksAt(game: GameRecord, cursor: number): Clocks {
  const start = initialClockMs(game.headers['TimeControl']);
  let w: number | null = start;
  let b: number | null = start;
  for (const ply of game.plies.slice(0, cursor)) {
    if (ply.clockMs === null) continue;
    if (ply.color === 'w') w = ply.clockMs;
    else b = ply.clockMs;
  }
  return { w, b };
}

const SECONDS_PER_MINUTE = 60;
const SECONDS_PER_HOUR = 3600;
/** Below this, clocks show tenths, as on broadcast overlays. */
const TENTHS_BELOW_MS = 10_000;

/** "1:02:03", "4:05", "0:07.4". */
export function formatClock(ms: number): string {
  const clamped = Math.max(0, ms);
  if (clamped < TENTHS_BELOW_MS) return `0:0${(clamped / MS_PER_SECOND).toFixed(1)}`;
  const total = Math.floor(clamped / MS_PER_SECOND);
  const hours = Math.floor(total / SECONDS_PER_HOUR);
  const minutes = Math.floor((total % SECONDS_PER_HOUR) / SECONDS_PER_MINUTE);
  const seconds = String(total % SECONDS_PER_MINUTE).padStart(2, '0');
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, '0')}:${seconds}`
    : `${minutes}:${seconds}`;
}

/** A temporary camera shot (same units as the presets: square = 1, White at +z). */
export interface CameraShot {
  readonly position: readonly [number, number, number];
  readonly target: readonly [number, number, number];
  readonly fov: number;
}

/** Shot distances: closer and lower than the presets, while keeping the neighbouring squares in frame. */
const SHOT = {
  checkmate: { back: 5.6, side: 3, height: 4, fov: 38 },
  default: { back: 6.2, side: 3.4, height: 4.6, fov: 40 },
} as const;

/**
 * A low, close shot on `square` from the mover's side of the board, slightly off-axis so the
 * pieces overlap like a television replay.
 */
export function shotOn(square: Square, mover: Color, moment: DramaticMoment): CameraShot {
  const [x, z] = squareToWorld(square);
  const s = moment === 'checkmate' ? SHOT.checkmate : SHOT.default;
  const toward = mover === 'w' ? 1 : -1; // White sits at +z
  const side = x <= 0 ? s.side : -s.side; // look from the board's centre outwards
  return {
    position: [x + side, s.height, z + toward * s.back],
    target: [x, 0.4, z],
    fov: s.fov,
  };
}
