import { describe, expect, it } from 'vitest';
import type { Classification } from '../classification/types';
import { harmonicMean, roundTo, weightedMean } from '../common/math';
import { DEFAULT_ANALYSIS_CONFIG, type AccuracySettings } from '../config/analysisConfig';
import {
  gameAccuracy,
  plyAccuracy,
  resolveWindowSize,
  volatilityWeights,
  type AccuracyPly,
} from './gameAccuracy';
import { moveAccuracy } from './moveAccuracy';

const settings = DEFAULT_ANALYSIS_CONFIG.accuracy;
const withSettings = (overrides: Partial<AccuracySettings>): AccuracySettings => ({
  ...settings,
  ...overrides,
});

const colorOf = (i: number) => (i % 2 === 0 ? 'w' : 'b');
const ply = (
  i: number,
  deltaWin: number,
  classification: Classification = 'excellent',
): AccuracyPly => ({
  color: colorOf(i),
  classification,
  deltaWin,
});

/** White-POV curve implied by per-ply losses: White's losses lower it, Black's raise it. */
function curveFromLosses(deltas: readonly number[], start = 50): number[] {
  const curve = [start];
  deltas.forEach((delta, i) => {
    const prev = curve[curve.length - 1] ?? start;
    const next = colorOf(i) === 'w' ? prev - delta : prev + delta;
    curve.push(Math.min(100, Math.max(0, next)));
  });
  return curve;
}

describe('resolveWindowSize', () => {
  it("'auto' → clamp(floor(plies / 10), 2, 8): 15 plies → 2, 60 → 6, 200 → 8", () => {
    expect(resolveWindowSize(15, 'auto')).toBe(2);
    expect(resolveWindowSize(60, 'auto')).toBe(6);
    expect(resolveWindowSize(200, 'auto')).toBe(8);
    expect(resolveWindowSize(0, 'auto')).toBe(2);
  });

  it('an explicit integer is returned as-is (capped at plies)', () => {
    expect(resolveWindowSize(30, 5)).toBe(5);
    expect(resolveWindowSize(4, 10)).toBe(4);
  });
});

describe('volatilityWeights (§3.5 step 13)', () => {
  it('returns exactly one weight per ply (curve.length - 1)', () => {
    for (const plies of [1, 2, 7, 33, 120]) {
      const curve = Array.from({ length: plies + 1 }, (_, i) => 50 + Math.sin(i) * 10);
      expect(volatilityWeights(curve, settings)).toHaveLength(plies);
      expect(volatilityWeights(curve, withSettings({ volatilityWindow: 6 }))).toHaveLength(plies);
    }
    expect(volatilityWeights([50], settings)).toEqual([]);
  });

  it('a flat Win% curve gives every ply the minimum weight', () => {
    const weights = volatilityWeights(Array<number>(41).fill(50), settings);
    expect(new Set(weights)).toEqual(new Set([settings.minVolatilityWeight]));
  });

  it('a sharp swing gives the plies in that window a higher weight than quiet plies', () => {
    const curve = Array<number>(21).fill(50);
    curve[10] = 85;
    curve[11] = 30;
    const weights = volatilityWeights(curve, settings);
    const quiet = weights[2] ?? 0;
    expect(weights[9]).toBeGreaterThan(quiet);
    expect(weights[10]).toBeGreaterThan(quiet);
    expect(weights[11]).toBeGreaterThan(quiet);
    expect(weights[18]).toBe(quiet);
  });

  it('weights are clamped to [minVolatilityWeight, maxVolatilityWeight]', () => {
    const zigzag = Array.from({ length: 31 }, (_, i) => (i % 2 === 0 ? 0 : 100));
    const weights = volatilityWeights(zigzag, settings);
    expect(Math.max(...weights)).toBe(settings.maxVolatilityWeight);
    const custom = volatilityWeights(
      Array<number>(11).fill(50),
      withSettings({ minVolatilityWeight: 2 }),
    );
    expect(Math.min(...custom)).toBe(2);
  });
});

describe('gameAccuracy (§3.5 steps 11–14)', () => {
  it('all-best game (ΔWin% = 0 everywhere) → 100.0 for both colours', () => {
    const plies = Array.from({ length: 30 }, (_, i) => ply(i, 0, 'best'));
    expect(gameAccuracy(plies, curveFromLosses(plies.map(() => 0)), settings)).toEqual({
      w: 100,
      b: 100,
    });
  });

  it('final value = round((weightedMean + harmonicMean) / 2, 1)', () => {
    const deltas = [0, 3, 12, 0, 1, 25, 6, 0];
    const plies = deltas.map((d, i) => ply(i, d));
    const curve = curveFromLosses(deltas);
    const weights = volatilityWeights(curve, settings);

    const expected = (color: 'w' | 'b') => {
      const indices = deltas.map((_, i) => i).filter((i) => colorOf(i) === color);
      const scores = indices.map((i) => moveAccuracy(deltas[i] ?? 0));
      const w = indices.map((i) => weights[i] ?? 0);
      return roundTo((weightedMean(scores, w) + harmonicMean(scores)) / 2, 1);
    };
    const result = gameAccuracy(plies, curve, settings);
    expect(result).toEqual({ w: expected('w'), b: expected('b') });
    expect(Number.isInteger(result.w * 10)).toBe(true);
  });

  it("theoryMode 'score-100' counts Theory plies as 100", () => {
    const plies = [ply(0, 0, 'theory'), ply(1, 0, 'theory'), ply(2, 30), ply(3, 0)];
    const curve = curveFromLosses([0, 0, 30, 0]);
    const counted = gameAccuracy(plies, curve, withSettings({ theoryMode: 'score-100' }));
    const excluded = gameAccuracy(plies, curve, withSettings({ theoryMode: 'exclude' }));
    // The 100-scored book move lifts White's average above the lone blunder.
    expect(counted.w).toBeGreaterThan(excluded.w);
  });

  it("theoryMode 'exclude' removes Theory plies from the denominator", () => {
    const plies = [ply(0, 0, 'theory'), ply(1, 0, 'theory'), ply(2, 30), ply(3, 0)];
    const curve = curveFromLosses([0, 0, 30, 0]);
    const excluded = gameAccuracy(plies, curve, withSettings({ theoryMode: 'exclude' }));
    // Only White's blunder remains: both means equal the single move's score.
    expect(excluded.w).toBe(roundTo(moveAccuracy(30), 1));
    expect(excluded.b).toBe(100);
  });

  it('a player with no scored plies gets 100', () => {
    const plies = [ply(0, 0, 'theory'), ply(1, 0, 'theory')];
    expect(gameAccuracy(plies, [50, 50, 50], withSettings({ theoryMode: 'exclude' }))).toEqual({
      w: 100,
      b: 100,
    });
    expect(gameAccuracy([], [50], settings)).toEqual({ w: 100, b: 100 });
  });

  it('one blunder in a sharp position costs more than the same ΔWin% in a quiet one', () => {
    // White: four good moves and one 25-point blunder at ply 8. Same moves, two curves.
    const deltas = [1, 0, 1, 0, 1, 0, 1, 0, 25, 0, 1, 0];
    const plies = deltas.map((d, i) => ply(i, d));
    const quietCurve = Array<number>(deltas.length + 1).fill(50);
    const sharpCurve = [...quietCurve];
    sharpCurve[7] = 80;
    sharpCurve[8] = 20;
    sharpCurve[9] = 75;
    const quiet = gameAccuracy(plies, quietCurve, settings);
    const sharp = gameAccuracy(plies, sharpCurve, settings);
    expect(sharp.w).toBeLessThan(quiet.w);
  });

  it('plausibility: a typical 1500-level game lands between 55 and 85 (sanity check on fixture)', () => {
    // Synthetic club-level profile per side over 40 moves: 20 near-perfect moves,
    // 10 small slips, 5 inaccuracies, 3 mistakes, 2 blunders (deterministic order).
    const profile = [
      ...Array<number>(20).fill(0.8),
      ...Array<number>(10).fill(3.2),
      ...Array<number>(5).fill(7),
      ...Array<number>(3).fill(14),
      ...Array<number>(2).fill(28),
    ];
    const shuffled = profile.map((d, i) => profile[(i * 17) % profile.length] ?? d);
    const deltas = shuffled.flatMap((d, i) => [d, shuffled[(i + 11) % shuffled.length] ?? d]);
    const plies = deltas.map((d, i) => ply(i, d));
    const result = gameAccuracy(plies, curveFromLosses(deltas), settings);
    for (const value of [result.w, result.b]) {
      expect(value).toBeGreaterThanOrEqual(55);
      expect(value).toBeLessThanOrEqual(85);
    }
  });

  it('rejects a curve that does not have plies + 1 entries', () => {
    expect(() => gameAccuracy([ply(0, 0)], [50], settings)).toThrow(RangeError);
  });
});

describe('plyAccuracy — the per-move figure and the aggregate share one rule (§3.5 step 11)', () => {
  it("Theory under 'score-100' is 100 and counted, whatever the search noise", () => {
    expect(plyAccuracy(ply(0, 3.5, 'theory'), withSettings({ theoryMode: 'score-100' }))).toEqual({
      value: 100,
      counted: true,
    });
  });

  it("Theory under 'exclude' shows moveAccuracy(ΔWin%) but is not counted", () => {
    expect(plyAccuracy(ply(0, 3.5, 'theory'), withSettings({ theoryMode: 'exclude' }))).toEqual({
      value: moveAccuracy(3.5),
      counted: false,
    });
  });

  it('non-Theory plies are moveAccuracy(ΔWin%) and counted in both modes', () => {
    for (const theoryMode of ['score-100', 'exclude'] as const) {
      expect(plyAccuracy(ply(0, 12, 'mistake'), withSettings({ theoryMode }))).toEqual({
        value: moveAccuracy(12),
        counted: true,
      });
    }
  });

  it("the aggregate equals the means of the counted plyAccuracy values ('score-100')", () => {
    // Two plies per colour; the window covers the whole curve so every weight is the same.
    const plies = [ply(0, 4, 'theory'), ply(1, 0, 'theory'), ply(2, 10), ply(3, 0)];
    const curve = [50, 50, 50, 50, 50];
    const s = withSettings({ theoryMode: 'score-100', volatilityWindow: 5 });
    const white = [plyAccuracy(plies[0]!, s).value, plyAccuracy(plies[2]!, s).value];
    expect(white[0]).toBe(100);
    const expectedW = roundTo((weightedMean(white, [1, 1]) + harmonicMean(white)) / 2, 1);
    expect(gameAccuracy(plies, curve, s).w).toBe(expectedW);
  });
});
