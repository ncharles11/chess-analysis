import { Chess, DEFAULT_POSITION } from 'chess.js';
import { InvalidPositionError } from '../common/errors';
import type { GameRecord } from './types';

const MS_PER_SECOND = 1000;
const SECONDS_PER_MINUTE = 60;
const SECONDS_PER_HOUR = 3600;

/** `[%clk h:mm:ss]` as written by Lichess / Chess.com (tenths kept when present). */
export function formatClockComment(clockMs: number): string {
  const totalSeconds = clockMs / MS_PER_SECOND;
  const hours = Math.floor(totalSeconds / SECONDS_PER_HOUR);
  const minutes = Math.floor((totalSeconds % SECONDS_PER_HOUR) / SECONDS_PER_MINUTE);
  const seconds = totalSeconds % SECONDS_PER_MINUTE;
  const secondsText = Number.isInteger(seconds)
    ? String(seconds).padStart(2, '0')
    : seconds.toFixed(1).padStart(4, '0');
  return `[%clk ${hours}:${String(minutes).padStart(2, '0')}:${secondsText}]`;
}

/**
 * PGN of a GameRecord (headers, moves, `[%clk]` comments, result). Lets games that never had
 * a PGN (manual entry) be saved and exported like any other. Re-parsing the output yields
 * the same plies.
 */
export function gameToPgn(game: GameRecord): string {
  const chess = new Chess(game.initialFen);
  for (const [key, value] of Object.entries(game.headers)) {
    if (key !== 'FEN' && key !== 'SetUp') chess.setHeader(key, value);
  }
  chess.setHeader('White', game.white.name);
  chess.setHeader('Black', game.black.name);
  chess.setHeader('Result', game.result);
  if (game.initialFen !== DEFAULT_POSITION) {
    chess.setHeader('SetUp', '1');
    chess.setHeader('FEN', game.initialFen);
  }
  for (const ply of game.plies) {
    try {
      chess.move(ply.san);
    } catch {
      throw new InvalidPositionError(
        `Ply ${ply.index} (${ply.san}) is illegal in ${ply.fenBefore}`,
      );
    }
    if (ply.clockMs !== null) chess.setComment(formatClockComment(ply.clockMs));
  }
  return chess.pgn();
}
