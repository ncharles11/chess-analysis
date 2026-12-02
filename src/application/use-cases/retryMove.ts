import {
  applyUciMove,
  bestScoreOf,
  judgeRetryAttempt,
  normalizeScore,
  sameUciMove,
  type AnalysisConfig,
  type PlyAnalysis,
  type RetryJudgement,
  type UciMove,
} from '@/domain';
import type { EngineAnalyzer } from '../ports/EngineAnalyzer';

export interface EvaluateRetryDeps {
  /** Returns the booted engine (shared with the analysis; searches are serialised). */
  readonly engine: () => Promise<EngineAnalyzer>;
}

export interface RetryAttemptRequest {
  /** The analysed ply being retried (its input carries best1 / best2 of the position). */
  readonly ply: PlyAnalysis;
  readonly uci: UciMove;
  /** Config of the original analysis, so the attempt is searched at the same depth. */
  readonly config: AnalysisConfig;
  readonly signal?: AbortSignal;
}

export interface RetryOutcome extends RetryJudgement {
  readonly san: string;
  readonly uci: UciMove;
}

/**
 * Phase 3 retry mode (§2.4): rates a move the user tries in the position before their
 * mistake. The engine move is accepted without a search; any other move is searched like
 * position i+1 of the analysis (decision D2) and run through the §3.3 pipeline.
 * Resolves with null for an illegal move.
 */
export const createEvaluateRetryAttempt =
  ({ engine }: EvaluateRetryDeps) =>
  async ({ ply, uci, config, signal }: RetryAttemptRequest): Promise<RetryOutcome | null> => {
    const played = applyUciMove(ply.input.fenBefore, uci);
    if (!played) return null;
    if (sameUciMove(uci, ply.input.best1.move)) {
      const judgement = judgeRetryAttempt(
        ply,
        { uci, fenAfter: played.fenAfter, evalAfter: ply.input.best1.eval },
        config,
      );
      return { ...judgement, san: played.san, uci };
    }
    const analyzer = await engine();
    const evaluation = await analyzer.analyzePosition(
      played.fenAfter,
      config.engine,
      signal ? { signal } : {},
    );
    const evalAfter = normalizeScore(bestScoreOf(evaluation), 'opponent-to-move');
    const judgement = judgeRetryAttempt(ply, { uci, fenAfter: played.fenAfter, evalAfter }, config);
    return { ...judgement, san: played.san, uci };
  };
