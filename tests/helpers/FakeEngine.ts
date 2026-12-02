import type { EngineAnalyzer, EngineInfo, EngineProgress } from '@/application';
import type { EngineLine, Fen, PositionEvaluation } from '@/domain';

/**
 * Deterministic EngineAnalyzer for use-case tests: returns scripted evaluations
 * keyed by FEN, and records every call (to assert N+1 searches, abort, etc.).
 * When `onProgress` is given it streams the scripted result once at half depth,
 * then at full depth, like a real search reporting deeper complete sets.
 */
export class FakeEngine implements EngineAnalyzer {
  readonly calls: Fen[] = [];
  disposed = false;

  private readonly script:
    ReadonlyMap<Fen, PositionEvaluation> | ((fen: Fen) => PositionEvaluation);

  constructor(script: ReadonlyMap<Fen, PositionEvaluation> | ((fen: Fen) => PositionEvaluation)) {
    this.script = script;
  }

  init(): Promise<EngineInfo> {
    return Promise.resolve({ name: 'FakeEngine', flavor: 'test', threads: 1 });
  }

  analyzePosition(
    fen: Fen,
    _settings: unknown,
    options?: { signal?: AbortSignal; onProgress?: (p: EngineProgress) => void },
  ): Promise<PositionEvaluation> {
    if (options?.signal?.aborted) return Promise.reject(new DOMException('aborted', 'AbortError'));
    this.calls.push(fen);
    const result = typeof this.script === 'function' ? this.script(fen) : this.script.get(fen);
    if (!result) return Promise.reject(new Error(`FakeEngine: no scripted evaluation for ${fen}`));
    if (options?.onProgress) {
      const halfDepth = Math.max(1, Math.floor(result.depth / 2));
      options.onProgress({ fen, partial: { ...result, depth: halfDepth } });
      options.onProgress({ fen, partial: result });
    }
    return Promise.resolve(result);
  }

  dispose(): void {
    this.disposed = true;
  }
}

export const line = (rank: number, move: string, cp: number, depth = 16): EngineLine => ({
  rank,
  move,
  score: { kind: 'cp', value: cp },
  pv: [move],
  depth,
});
