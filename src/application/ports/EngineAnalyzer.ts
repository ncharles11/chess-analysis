import type { EngineSettings, Fen, PositionEvaluation } from '@/domain';

/** Identity of the loaded engine, returned by `init()`. */
export interface EngineInfo {
  readonly name: string;
  readonly flavor: string;
  readonly threads: number;
}

/** Streaming update while a position is being searched (eval bar "live" mode). */
export interface EngineProgress {
  readonly fen: Fen;
  readonly partial: PositionEvaluation;
}

/**
 * Driven port: a UCI chess engine. Implementations MUST:
 *  - return lines sorted by MultiPV rank, scores in side-to-move POV (raw UCI);
 *  - return `terminal` (and no lines) for game-over positions without searching;
 *  - serialise requests (one search at a time) and honour AbortSignal by
 *    sending `stop` and rejecting with an AbortError.
 */
export interface EngineAnalyzer {
  init(): Promise<EngineInfo>;
  analyzePosition(
    fen: Fen,
    settings: EngineSettings,
    options?: { signal?: AbortSignal; onProgress?: (p: EngineProgress) => void },
  ): Promise<PositionEvaluation>;
  dispose(): void;
}
