import { Chess, DEFAULT_POSITION } from 'chess.js';
import { PgnParseError, type PgnParser } from '@/application';
import type { GameRecord, GameResult, PlayerInfo, PlyRecord } from '@/domain';

const RESULTS: readonly GameResult[] = ['1-0', '0-1', '1/2-1/2', '*'];
const CLOCK_RE = /\[%clk\s+(\d+):(\d{1,2}):(\d{1,2}(?:\.\d+)?)\]/;

const parseClock = (comment: string | undefined): number | null => {
  const m = comment ? CLOCK_RE.exec(comment) : null;
  if (!m) return null;
  const [, h, min, s] = m;
  return Math.round((Number(h) * 3600 + Number(min) * 60 + Number(s)) * 1000);
};

const player = (headers: Record<string, string>, side: 'White' | 'Black'): PlayerInfo => {
  const elo = Number.parseInt(headers[`${side}Elo`] ?? '', 10);
  return {
    name: headers[side] ?? side,
    rating: Number.isFinite(elo) ? elo : null,
    title: headers[`${side}Title`] ?? null,
  };
};

/** Stable id from headers + moves (no crypto needed: used as a cache key only). */
const gameId = (text: string): string => {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return `g_${(h >>> 0).toString(36)}`;
};

export class ChessJsPgnParser implements PgnParser {
  split(pgnFile: string): string[] {
    return pgnFile
      .replace(/\r\n?/g, '\n')
      .split(/\n\s*\n(?=\[Event\s)/)
      .map((g) => g.trim())
      .filter((g) => g.length > 0);
  }

  parse(pgn: string, source: GameRecord['source'] = 'pgn'): GameRecord {
    const chess = new Chess();
    try {
      chess.loadPgn(pgn);
    } catch (err) {
      throw new PgnParseError(err instanceof Error ? err.message : 'Invalid PGN');
    }

    const headers = chess.getHeaders();
    const comments = new Map(chess.getComments().map((c) => [c.fen, c.comment]));
    const history = chess.history({ verbose: true });
    const initialFen = history[0]?.before ?? headers['FEN'] ?? DEFAULT_POSITION;

    const plies: PlyRecord[] = history.map((m, index) => ({
      index,
      moveNumber: Number.parseInt(m.before.split(' ')[5] ?? '1', 10),
      color: m.color,
      san: m.san,
      uci: m.lan,
      fenBefore: m.before,
      fenAfter: m.after,
      legalMovesCount: new Chess(m.before).moves().length,
      clockMs: parseClock(comments.get(m.after)),
    }));

    const rawResult = headers['Result'] ?? '*';
    const result = (RESULTS as readonly string[]).includes(rawResult)
      ? (rawResult as GameResult)
      : '*';

    return {
      id: gameId(pgn),
      source,
      headers,
      white: player(headers, 'White'),
      black: player(headers, 'Black'),
      result,
      initialFen,
      plies,
    };
  }
}
