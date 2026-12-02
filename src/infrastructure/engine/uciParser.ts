import type { EngineLine, EngineScore, UciMove } from '@/domain';

/** Tokens that introduce a value we do not consume but must skip over safely. */
const SCORE_BOUND_TOKENS = new Set(['lowerbound', 'upperbound']);

const parseInteger = (token: string | undefined): number | null => {
  if (token === undefined) return null;
  const value = Number.parseInt(token, 10);
  return Number.isFinite(value) ? value : null;
};

/**
 * Pure UCI output parsing (unit-tested without a worker).
 *
 * `info depth 18 seldepth 24 multipv 2 score cp -35 nodes ... pv e7e5 g1f3 ...`
 *   → { rank: 2, depth: 18, score: { kind: 'cp', value: -35 }, move: 'e7e5', pv: [...] }
 * `score mate -3` → { kind: 'mate', moves: -3 }
 *
 * Returns null for anything that is not a complete, exact principal-variation report:
 * `info string ...`, `currmove` updates, lines without `pv`, and `lowerbound` /
 * `upperbound` scores (aspiration-window fail-highs/lows are not exact evaluations).
 */
export function parseInfoLine(line: string): EngineLine | null {
  const tokens = line.trim().split(/\s+/);
  if (tokens[0] !== 'info' || tokens[1] === 'string') return null;

  let depth: number | null = null;
  let rank = 1;
  let score: EngineScore | null = null;
  let pv: UciMove[] = [];

  for (let i = 1; i < tokens.length; i++) {
    const token = tokens[i];
    switch (token) {
      case 'depth':
        depth = parseInteger(tokens[++i]);
        break;
      case 'multipv':
        rank = parseInteger(tokens[++i]) ?? 1;
        break;
      case 'score': {
        const kind = tokens[++i];
        const value = parseInteger(tokens[++i]);
        if (value === null) return null;
        if (kind === 'cp') score = { kind: 'cp', value };
        else if (kind === 'mate') score = { kind: 'mate', moves: value };
        else return null;
        if (SCORE_BOUND_TOKENS.has(tokens[i + 1] ?? '')) return null;
        break;
      }
      case 'pv':
        // `pv` is always the last field of an info line.
        pv = tokens.slice(i + 1);
        i = tokens.length;
        break;
      default:
        break;
    }
  }

  const move = pv[0];
  if (depth === null || score === null || move === undefined) return null;
  return { rank, depth, score, move, pv };
}

/** `bestmove e2e4 ponder e7e5` → 'e2e4'; `bestmove (none)` → null. */
export function parseBestMove(line: string): UciMove | null {
  const tokens = line.trim().split(/\s+/);
  if (tokens[0] !== 'bestmove') return null;
  const move = tokens[1];
  return move === undefined || move === '(none)' ? null : move;
}
