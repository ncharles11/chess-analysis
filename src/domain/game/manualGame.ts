import { Chess, DEFAULT_POSITION, validateFen } from 'chess.js';
import type { Fen } from '../chess/types';
import { InvalidPositionError } from '../common/errors';
import type { GameRecord, GameResult, PlyRecord } from './types';

/**
 * Manual entry (§2.1): a game built from moves played on the board, starting from the
 * standard position or a custom FEN. Pure and immutable: every move returns a NEW record.
 */

/** A move as dropped on the board. `promotion` is a lowercase piece letter (q, r, b, n). */
export interface BoardMove {
  readonly from: string;
  readonly to: string;
  readonly promotion?: string;
}

/** FNV-1a: a short, stable id for caches and React keys (not a security hash). */
function fnv1a(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  return (hash >>> 0).toString(36);
}

/** Result implied by the final position: mate decides, stalemate / insufficient material draw. */
function resultOf(chess: Chess): GameResult {
  if (chess.isCheckmate()) return chess.turn() === 'w' ? '0-1' : '1-0';
  if (chess.isDraw()) return '1/2-1/2';
  return '*';
}

function withPlies(initialFen: Fen, plies: readonly PlyRecord[]): GameRecord {
  const chess = new Chess(plies.at(-1)?.fenAfter ?? initialFen);
  const custom = initialFen !== DEFAULT_POSITION;
  return {
    id: `manual_${fnv1a([initialFen, ...plies.map((p) => p.uci)].join(' '))}`,
    source: 'manual',
    headers: {
      Event: 'Manual entry',
      ...(custom ? { SetUp: '1', FEN: initialFen } : {}),
    },
    white: { name: 'White', rating: null, title: null },
    black: { name: 'Black', rating: null, title: null },
    result: resultOf(chess),
    initialFen,
    plies,
  };
}

/** True when the side that is NOT to move is in check: unreachable, and unsafe to hand to an engine. */
function opponentInCheck(fen: Fen): boolean {
  const fields = fen.split(' ');
  fields[1] = fields[1] === 'w' ? 'b' : 'w';
  fields[3] = '-'; // an en-passant square is only valid for the real side to move
  return new Chess(fields.join(' ')).inCheck();
}

/**
 * Starts a manual game. Throws InvalidPositionError for a malformed or illegal FEN: chess.js
 * validation (six fields, exactly one king per side, no pawn on the first or last rank, …)
 * plus the check chess.js does not make: the side not to move must not be in check.
 */
export function createManualGame(fen: Fen = DEFAULT_POSITION): GameRecord {
  const trimmed = fen.trim().replace(/\s+/g, ' ');
  const validation = validateFen(trimmed);
  if (!validation.ok) {
    throw new InvalidPositionError(validation.error ?? 'Invalid FEN');
  }
  if (opponentInCheck(trimmed)) {
    throw new InvalidPositionError('Invalid FEN: the side not to move is in check');
  }
  // Normalise through chess.js so EPD lookups and engine input see a canonical FEN.
  return withPlies(new Chess(trimmed).fen(), []);
}

/**
 * Plays `move` after the first `atPly` plies (the board cursor), DISCARDING any later plies:
 * playing a different move mid-game starts a new line from there. Returns null when the move
 * is illegal, so a drop can simply be refused.
 */
export function playManualMove(
  game: GameRecord,
  atPly: number,
  move: BoardMove,
): GameRecord | null {
  const kept = game.plies.slice(0, Math.max(0, Math.min(atPly, game.plies.length)));
  const fenBefore = kept.at(-1)?.fenAfter ?? game.initialFen;
  const chess = new Chess(fenBefore);
  const legalMovesCount = chess.moves().length;
  let played;
  try {
    played = chess.move({
      from: move.from,
      to: move.to,
      ...(move.promotion ? { promotion: move.promotion } : {}),
    });
  } catch {
    return null;
  }
  const ply: PlyRecord = {
    index: kept.length,
    moveNumber: Number.parseInt(fenBefore.split(' ')[5] ?? '1', 10),
    color: played.color,
    san: played.san,
    uci: played.lan,
    fenBefore,
    fenAfter: played.after,
    legalMovesCount,
    clockMs: null,
  };
  return withPlies(game.initialFen, [...kept, ply]);
}

/** True when moving `from` → `to` in `fen` is a pawn reaching the last rank (needs a promotion piece). */
export function isPromotionMove(fen: Fen, from: string, to: string): boolean {
  const chess = new Chess(fen);
  return chess
    .moves({ verbose: true })
    .some((m) => m.from === from && m.to === to && m.promotion !== undefined);
}
