import {
  DEFAULT_ANALYSIS_CONFIG,
  normalizeScore,
  type AnalysisConfig,
  type ClassificationInput,
  type EngineScore,
  type NormalizedEval,
} from '@/domain';

/** Player-POV eval from centipawns. */
export const cp = (value: number): NormalizedEval =>
  normalizeScore({ kind: 'cp', value }, 'player-to-move');
/** Player-POV eval: player mates in n (n > 0) or is mated in |n| (n < 0). */
export const mate = (moves: number): NormalizedEval =>
  normalizeScore({ kind: 'mate', moves }, 'player-to-move');

export const score = {
  cp: (value: number): EngineScore => ({ kind: 'cp', value }),
  mate: (moves: number): EngineScore => ({ kind: 'mate', moves }),
};

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';

/**
 * Builder for ClassificationInput with sane defaults: a quiet, non-book move
 * that matches the engine's best move in an equal position.
 * Override only what the test is about.
 */
export function makeInput(overrides: Partial<ClassificationInput> = {}): ClassificationInput {
  return {
    ply: 0,
    color: 'w',
    fenBefore: START,
    fenAfter: AFTER_E4,
    movePlayed: 'e2e4',
    legalMovesCount: 20,
    best1: { move: 'e2e4', eval: cp(30) },
    best2: { move: 'd2d4', eval: cp(25) },
    evalAfter: cp(30),
    isBookMove: false,
    allPreviousInBook: false,
    ...overrides,
  };
}

export const makeConfig = (
  classification: Partial<AnalysisConfig['classification']> = {},
): AnalysisConfig => ({
  ...DEFAULT_ANALYSIS_CONFIG,
  classification: { ...DEFAULT_ANALYSIS_CONFIG.classification, ...classification },
});
