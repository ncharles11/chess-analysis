import { describe, expect, it } from 'vitest';
import type { GameAnalysis } from '@/domain';
import { buildEvalGraphData, toPositionIndex } from './evalGraphData';

const analysis = {
  whiteWinCurve: [50, 55, 40],
  plies: [
    { ply: { moveNumber: 1, color: 'w', san: 'e4' }, result: { classification: 'best' } },
    { ply: { moveNumber: 1, color: 'b', san: 'f6' }, result: { classification: 'mistake' } },
  ],
} as unknown as GameAnalysis;

describe('eval graph data', () => {
  it('has one point per position, each tagged with the move that reached it', () => {
    expect(buildEvalGraphData(analysis)).toEqual([
      { index: 0, whiteWin: 50, moveLabel: null, classification: null },
      { index: 1, whiteWin: 55, moveLabel: '1. e4', classification: 'best' },
      { index: 2, whiteWin: 40, moveLabel: '1… f6', classification: 'mistake' },
    ]);
  });

  it('accepts numeric or numeric-string indexes within range only', () => {
    expect(toPositionIndex(2, 3)).toBe(2);
    expect(toPositionIndex('1', 3)).toBe(1);
    expect(toPositionIndex(3, 3)).toBeNull();
    expect(toPositionIndex(undefined, 3)).toBeNull();
    expect(toPositionIndex('x', 3)).toBeNull();
  });
});
