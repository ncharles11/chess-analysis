/** Restricts `value` to the closed interval [min, max]. */
export const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

/** Arithmetic mean. Returns 0 for an empty array. */
export const mean = (xs: readonly number[]): number =>
  xs.length === 0 ? 0 : xs.reduce((s, x) => s + x, 0) / xs.length;

/** Population standard deviation (what lichess uses for volatility). */
export const standardDeviation = (xs: readonly number[]): number => {
  if (xs.length === 0) return 0;
  const m = mean(xs);
  return Math.sqrt(mean(xs.map((x) => (x - m) ** 2)));
};

/** Weighted arithmetic mean. Returns 0 when the weights sum to 0. Throws `RangeError` on a length mismatch. */
export const weightedMean = (xs: readonly number[], weights: readonly number[]): number => {
  if (xs.length !== weights.length) throw new RangeError('weightedMean: length mismatch');
  let num = 0;
  let den = 0;
  xs.forEach((x, i) => {
    const w = weights[i] ?? 0;
    num += x * w;
    den += w;
  });
  return den === 0 ? 0 : num / den;
};

/**
 * Harmonic mean. Zeros are floored to `epsilon` so a single 0% move does not
 * collapse the whole game to 0 (accuracy values are in [0, 100]).
 */
export const harmonicMean = (xs: readonly number[], epsilon = 1e-3): number =>
  xs.length === 0 ? 0 : xs.length / xs.reduce((s, x) => s + 1 / Math.max(x, epsilon), 0);

/** Rounds `value` to `decimals` decimal places (`Math.round` semantics). */
export const roundTo = (value: number, decimals: number): number => {
  const f = 10 ** decimals;
  return Math.round(value * f) / f;
};
