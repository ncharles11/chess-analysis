import { describe, expect, it } from 'vitest';
import type { PositionEvaluation } from '@/domain';
import { formatEval, formatPositionEval } from './formatEval';

const cp = (value: number) => ({ kind: 'cp', value }) as const;
const mate = (moves: number) => ({ kind: 'mate', moves }) as const;

describe('formatEval (White POV)', () => {
  it('formats centipawns with one decimal and an explicit plus sign', () => {
    expect(formatEval(cp(140), 'w')).toBe('+1.4');
    expect(formatEval(cp(-30), 'w')).toBe('-0.3');
    expect(formatEval(cp(1234), 'w')).toBe('+12.3');
  });

  it('flips the sign when Black is to move', () => {
    expect(formatEval(cp(140), 'b')).toBe('-1.4');
    expect(formatEval(cp(-30), 'b')).toBe('+0.3');
  });

  it('shows "0.0" for equal positions, never "-0.0"', () => {
    expect(formatEval(cp(0), 'w')).toBe('0.0');
    expect(formatEval(cp(-4), 'w')).toBe('0.0');
    expect(formatEval(cp(4), 'b')).toBe('0.0');
  });

  it('formats mates as M3 / -M2 from White POV', () => {
    expect(formatEval(mate(3), 'w')).toBe('M3');
    expect(formatEval(mate(-2), 'w')).toBe('-M2');
    expect(formatEval(mate(2), 'b')).toBe('-M2');
    expect(formatEval(mate(-3), 'b')).toBe('M3');
  });

  it('shows the result when the side to move is checkmated (mate 0)', () => {
    expect(formatEval(mate(0), 'b')).toBe('1-0');
    expect(formatEval(mate(0), 'w')).toBe('0-1');
  });
});

describe('formatPositionEval', () => {
  const position = (overrides: Partial<PositionEvaluation>): PositionEvaluation => ({
    fen: 'x',
    depth: 16,
    lines: [],
    terminal: null,
    ...overrides,
  });

  it('labels terminal positions and falls back to the best line', () => {
    expect(formatPositionEval(position({ terminal: 'checkmate' }), 'b')).toBe('1-0');
    expect(formatPositionEval(position({ terminal: 'stalemate' }), 'w')).toBe('½-½');
    expect(
      formatPositionEval(
        position({ lines: [{ rank: 1, move: 'e2e4', score: cp(25), pv: ['e2e4'], depth: 16 }] }),
        'w',
      ),
    ).toBe('+0.3');
  });
});
