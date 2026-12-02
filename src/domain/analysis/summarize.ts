import { CLASSIFICATIONS, type Classification } from '../classification/types';
import type { ClassificationCounts } from './types';

/** A count record with every classification present and set to 0. */
export const emptyCounts = (): Record<Classification, number> =>
  Object.fromEntries(CLASSIFICATIONS.map((c) => [c, 0])) as Record<Classification, number>;

/** Tallies an iterable of classifications into one count per category. */
export function countClassifications(
  classifications: Iterable<Classification>,
): ClassificationCounts {
  const counts = emptyCounts();
  for (const c of classifications) counts[c] += 1;
  return counts;
}
