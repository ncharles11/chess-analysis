import type { EngineLine } from '@/domain';

/**
 * Collects the `info` lines of ONE search and keeps the deepest COMPLETE MultiPV set
 * (every expected rank reported at the same depth), so the reported depth is always
 * one at which all lines are consistent.
 *
 * Type-only imports on purpose: `scripts/record-fixture.mjs` imports this file directly
 * under Node's TypeScript type stripping, so the recorded fixture is collected by the
 * exact same rule as the browser adapter.
 */
export class SearchCollector {
  private readonly byDepth = new Map<number, Map<number, EngineLine>>();
  private readonly latestByRank = new Map<number, EngineLine>();
  private complete: EngineLine[] | null = null;
  private readonly expectedLines: number;

  constructor(expectedLines: number) {
    this.expectedLines = expectedLines;
  }

  /** Returns the new complete set when this line completes one, else null. */
  add(line: EngineLine): readonly EngineLine[] | null {
    if (line.rank > this.expectedLines) return null;
    this.latestByRank.set(line.rank, line);
    const atDepth = this.byDepth.get(line.depth) ?? new Map<number, EngineLine>();
    atDepth.set(line.rank, line);
    this.byDepth.set(line.depth, atDepth);
    if (atDepth.size < this.expectedLines) return null;
    if (this.complete && (this.complete[0]?.depth ?? 0) > line.depth) return null;
    this.complete = [...atDepth.values()].sort((a, b) => a.rank - b.rank);
    return this.complete;
  }

  /** Deepest complete set, or the latest line per rank when no depth completed (very short searches). */
  result(): readonly EngineLine[] {
    return this.complete ?? [...this.latestByRank.values()].sort((a, b) => a.rank - b.rank);
  }
}
