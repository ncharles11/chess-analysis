import { describe, expect, it } from 'vitest';
import { parseBestMove, parseInfoLine } from './uciParser';

describe('parseInfoLine', () => {
  it('parses depth, multipv rank, cp score, first pv move and full pv', () => {
    const line =
      'info depth 18 seldepth 24 multipv 2 score cp -35 nodes 15978 nps 665750 hashfull 4 time 24 pv e7e5 g1f3 b8c6';
    expect(parseInfoLine(line)).toEqual({
      rank: 2,
      depth: 18,
      score: { kind: 'cp', value: -35 },
      move: 'e7e5',
      pv: ['e7e5', 'g1f3', 'b8c6'],
    });
  });

  it('parses "score mate -3" as { kind: mate, moves: -3 }', () => {
    const parsed = parseInfoLine('info depth 20 multipv 1 score mate -3 nodes 1 pv e8d7 d1d7');
    expect(parsed?.score).toEqual({ kind: 'mate', moves: -3 });
  });

  it('defaults multipv to 1 when absent', () => {
    expect(parseInfoLine('info depth 5 score cp 12 pv e2e4')?.rank).toBe(1);
  });

  it('returns null for lowerbound / upperbound scores', () => {
    expect(parseInfoLine('info depth 12 multipv 1 score cp 40 lowerbound pv e2e4')).toBeNull();
    expect(parseInfoLine('info depth 12 multipv 1 score cp 40 upperbound pv e2e4')).toBeNull();
  });

  it('returns null for "info string ..." and lines without pv', () => {
    expect(parseInfoLine('info string NNUE evaluation using nn-xyz.nnue')).toBeNull();
    expect(parseInfoLine('info depth 10 currmove e2e4 currmovenumber 1')).toBeNull();
    expect(parseInfoLine('info depth 0 score mate 0')).toBeNull();
    expect(parseInfoLine('readyok')).toBeNull();
  });
});

describe('parseBestMove', () => {
  it('"bestmove e2e4 ponder e7e5" → e2e4', () => {
    expect(parseBestMove('bestmove e2e4 ponder e7e5')).toBe('e2e4');
  });

  it('"bestmove (none)" → null', () => {
    expect(parseBestMove('bestmove (none)')).toBeNull();
    expect(parseBestMove('info depth 1')).toBeNull();
  });
});
