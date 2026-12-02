import type { Color } from '../chess/types';
import type { Classification } from '../classification/types';
import type { AccuracySettings } from '../config/analysisConfig';
import { clamp, harmonicMean, roundTo, standardDeviation, weightedMean } from '../common/math';
import { moveAccuracy } from './moveAccuracy';

export interface AccuracyPly {
  readonly color: Color;
  readonly classification: Classification;
  /** ΔWin% of the move from the mover's POV. */
  readonly deltaWin: number;
}

export interface GameAccuracy {
  readonly w: number;
  readonly b: number;
}

/** D12: 'auto' window = clamp(floor(plies / 10), MIN, MAX) — lichess default. */
export const AUTO_WINDOW_MIN = 2;
export const AUTO_WINDOW_MAX = 8;
const AUTO_WINDOW_PLIES_PER_STEP = 10;
/** Score of a player with no scored ply (e.g. all-Theory with theoryMode 'exclude'). */
const NO_SCORED_PLY_ACCURACY = 100;
const THEORY_ACCURACY = 100;

/** Resolves the sliding-window size in plies; an explicit size is capped at the ply count. */
export function resolveWindowSize(
  plyCount: number,
  setting: AccuracySettings['volatilityWindow'],
): number {
  if (setting === 'auto') {
    return clamp(
      Math.floor(plyCount / AUTO_WINDOW_PLIES_PER_STEP),
      AUTO_WINDOW_MIN,
      AUTO_WINDOW_MAX,
    );
  }
  return Math.min(setting, Math.max(plyCount, 1));
}

/**
 * §3.5 step 13. `whiteWinCurve` has plies + 1 entries (positions 0..N, White POV).
 * Returns one weight per ply: the population std-dev of the window that ENDS on
 * (or, for the first plies, starts at) that ply, clamped to [min, max] weight.
 *
 * Same construction as lichess: with a window of w points over the N+1 curve,
 * the first (w − 2) plies reuse the opening window, then every sliding window
 * of w points maps to one ply — exactly N windows in total.
 */
export function volatilityWeights(
  whiteWinCurve: readonly number[],
  settings: AccuracySettings,
): number[] {
  const plyCount = whiteWinCurve.length - 1;
  if (plyCount <= 0) return [];

  // A window spans curve POINTS; it needs at least 2 and at most the whole curve.
  const window = clamp(
    resolveWindowSize(plyCount, settings.volatilityWindow),
    2,
    whiteWinCurve.length,
  );
  const openingWindow = whiteWinCurve.slice(0, window);
  const windows: (readonly number[])[] = [
    ...Array.from({ length: window - 2 }, () => openingWindow),
    ...Array.from({ length: whiteWinCurve.length - window + 1 }, (_, start) =>
      whiteWinCurve.slice(start, start + window),
    ),
  ];

  return windows.map((xs) =>
    clamp(standardDeviation(xs), settings.minVolatilityWeight, settings.maxVolatilityWeight),
  );
}

/**
 * Accuracy of ONE ply, as displayed and as aggregated (§3.5 step 11). The single
 * source of truth for both, so the per-move figure and the game score never disagree:
 *  - Theory + 'score-100': value 100, counted.
 *  - Theory + 'exclude':   value = moveAccuracy(ΔWin%) (shown for information), NOT counted.
 *  - any other ply:        value = moveAccuracy(ΔWin%), counted.
 */
export interface PlyAccuracy {
  readonly value: number;
  /** False when the ply is left out of the game aggregate (Theory with theoryMode 'exclude'). */
  readonly counted: boolean;
}

export function plyAccuracy(ply: AccuracyPly, settings: AccuracySettings): PlyAccuracy {
  if (ply.classification === 'theory') {
    return settings.theoryMode === 'exclude'
      ? { value: moveAccuracy(ply.deltaWin), counted: false }
      : { value: THEORY_ACCURACY, counted: true };
  }
  return { value: moveAccuracy(ply.deltaWin), counted: true };
}

/**
 * §3.5 steps 11–14: per colour, accuracy = round((weightedMean + harmonicMean) / 2, decimals)
 * (decision D13), where Theory plies are scored 100 or excluded according to
 * settings.theoryMode. A player with zero scored plies gets 100.
 */
export function gameAccuracy(
  plies: readonly AccuracyPly[],
  whiteWinCurve: readonly number[],
  settings: AccuracySettings,
): GameAccuracy {
  if (whiteWinCurve.length !== plies.length + 1) {
    throw new RangeError(
      `gameAccuracy: whiteWinCurve must have plies + 1 = ${plies.length + 1} entries, got ${whiteWinCurve.length}`,
    );
  }
  const weights = volatilityWeights(whiteWinCurve, settings);

  const forColor = (color: Color): number => {
    const scores: number[] = [];
    const scoreWeights: number[] = [];
    plies.forEach((ply, i) => {
      if (ply.color !== color) return;
      const { value, counted } = plyAccuracy(ply, settings);
      if (!counted) return;
      scores.push(value);
      scoreWeights.push(weights[i] ?? settings.minVolatilityWeight);
    });
    if (scores.length === 0) return NO_SCORED_PLY_ACCURACY;
    const combined = (weightedMean(scores, scoreWeights) + harmonicMean(scores)) / 2;
    return roundTo(combined, settings.decimals);
  };

  return { w: forColor('w'), b: forColor('b') };
}
