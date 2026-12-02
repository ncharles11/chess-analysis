import { describe, expect, it } from 'vitest';
import { cpToWinPercent, normalizeScore, winPercentLoss, whiteWinPercent } from './winProbability';

describe('cpToWinPercent (§3.2)', () => {
  it.each([
    [0, 50],
    [100, 59.103],
    [300, 75.113],
    [500, 86.307],
    [800, 95.006],
  ])('cp %i → %f%%', (cp, expected) => {
    expect(cpToWinPercent(cp)).toBeCloseTo(expected, 2);
  });

  it('is symmetric: W(cp) + W(-cp) = 100', () => {
    for (const cp of [12, 150, 420, 2000])
      expect(cpToWinPercent(cp) + cpToWinPercent(-cp)).toBeCloseTo(100, 9);
  });

  it('penalises the same cp swing less when already winning (§2.3 rationale)', () => {
    const fromWinning = cpToWinPercent(800) - cpToWinPercent(500); // +8 → +5
    const fromEqual = cpToWinPercent(0) - cpToWinPercent(-300); // 0 → -3
    expect(fromWinning).toBeLessThan(10); // ≈ 8.7 → Inaccuracy
    expect(fromEqual).toBeGreaterThanOrEqual(20); // ≈ 25.1 → Blunder
  });
});

describe('normalizeScore (§3.2)', () => {
  it('keeps cp as-is for the player to move and negates it after the move', () => {
    expect(normalizeScore({ kind: 'cp', value: 120 }, 'player-to-move').cp).toBe(120);
    expect(normalizeScore({ kind: 'cp', value: 120 }, 'opponent-to-move').cp).toBe(-120);
  });

  it('maps M+n to Win% 100 and cp 10000 - 10n with mateFor = n', () => {
    expect(normalizeScore({ kind: 'mate', moves: 3 }, 'player-to-move')).toEqual({
      cp: 9970,
      mateFor: 3,
      mateAgainst: null,
      winPercent: 100,
    });
  });

  it('maps M-n to Win% 0 and cp -(10000 - 10n) with mateAgainst = n', () => {
    expect(normalizeScore({ kind: 'mate', moves: -2 }, 'player-to-move')).toEqual({
      cp: -9980,
      mateFor: null,
      mateAgainst: 2,
      winPercent: 0,
    });
  });

  it('a mate for the opponent-to-move is a mate against the player', () => {
    const n = normalizeScore({ kind: 'mate', moves: 4 }, 'opponent-to-move');
    expect(n.mateAgainst).toBe(4);
    expect(n.winPercent).toBe(0);
  });

  it('mate 0 after the move (opponent checkmated) is a mate-in-0 FOR the player', () => {
    const n = normalizeScore({ kind: 'mate', moves: 0 }, 'opponent-to-move');
    expect(n).toMatchObject({ mateFor: 0, winPercent: 100, cp: 10000 });
  });
});

describe('winPercentLoss', () => {
  it('is max(0, before - after)', () => {
    expect(winPercentLoss(60, 45)).toBe(15);
    expect(winPercentLoss(45, 60)).toBe(0);
  });
});

describe('whiteWinPercent', () => {
  it('flips the side-to-move score for Black', () => {
    const ev = {
      fen: 'x',
      depth: 10,
      terminal: null,
      lines: [
        { rank: 1, move: 'e7e5', score: { kind: 'cp', value: 300 } as const, pv: [], depth: 10 },
      ],
    };
    expect(whiteWinPercent(ev, 'b')).toBeCloseTo(100 - 75.113, 2);
  });
  it('scores checkmate positions without lines', () => {
    expect(whiteWinPercent({ fen: 'x', depth: 0, terminal: 'checkmate', lines: [] }, 'b')).toBe(
      100,
    );
    expect(whiteWinPercent({ fen: 'x', depth: 0, terminal: 'stalemate', lines: [] }, 'w')).toBe(50);
  });
});
