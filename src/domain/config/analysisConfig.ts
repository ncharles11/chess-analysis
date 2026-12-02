import { InvalidConfigError } from '../common/errors';

/**
 * Every tunable of the analysis pipeline (§3.7 + documented extensions, see
 * architecture.md §7). Percentages are Win% points in [0, 100] (2 means 2%).
 *
 * The domain NEVER imports DEFAULT_ANALYSIS_CONFIG directly inside a rule:
 * the config is passed explicitly so tests and the UI can override any value.
 */
export interface EngineSettings {
  /** @spec MULTIPV — must be >= 2 (Critical detection needs eval_2). */
  readonly multiPv: number;
  /** Fixed search depth per position. */
  readonly depth: number;
  /** Optional time cap per position (ms). null = depth only. */
  readonly moveTimeMs: number | null;
}

export interface ClassificationThresholds {
  /** @spec WIN_LOSS_EXCELLENT — ΔWin% < this → Excellent. */
  readonly winLossExcellent: number;
  /** @spec WIN_LOSS_OKAY — ΔWin% < this → Okay. */
  readonly winLossOkay: number;
  /** @spec WIN_LOSS_INACCURACY — ΔWin% < this → Inaccuracy. */
  readonly winLossInaccuracy: number;
  /** @spec WIN_LOSS_MISTAKE — ΔWin% < this → Mistake, else Blunder. */
  readonly winLossMistake: number;

  /** @spec CRITICAL_SECOND_MOVE_GAP — Win%(eval_1) − Win%(eval_2) >= this. */
  readonly criticalSecondMoveGap: number;
  /** §3.3 step 4a — max ΔWin% for a Critical move that is not best_move_1. */
  readonly criticalMaxLoss: number;
  /** §3.3 step 4c — Win%(eval_1) must lie in [min, max]. */
  readonly criticalMinWinBefore: number;
  readonly criticalMaxWinBefore: number;

  /** @spec BRILLIANT_MAX_WIN_BEFORE */
  readonly brilliantMaxWinBefore: number;
  /** @spec BRILLIANT_MIN_WIN_AFTER */
  readonly brilliantMinWinAfter: number;
  /** §3.3 step 3a / §3.4 step 9 — max ΔWin% for a Brilliant move. */
  readonly brilliantMaxLoss: number;
  /** @spec BRILLIANT_MIN_MATERIAL_LOSS — SEE loss in material points. */
  readonly brilliantMinMaterialLoss: number;
  /** §3.4 step 10 — no sacrifice when eval_1 already > this (cp, player POV). */
  readonly sacrificeMaxAdvantageCp: number;

  /** §3.3 step 2 — missed mate becomes Blunder when Win%_after < this. */
  readonly missedMateBlunderBelow: number;
  /** §3.3 step 2 — missed mate penalty capped when eval_after >= this (cp). */
  readonly missedMateStillWinningCp: number;
  /** §3.3 step 2 — "allowed mate" only when Win%_before > this. */
  readonly allowedMateMinWinBefore: number;
  /** §3.3 step 2 — decided position band: > this or < (100 − this). */
  readonly decidedPositionWinPercent: number;

  /** Float tolerance for "ΔWin% == 0" (§3.3 step 5). */
  readonly zeroLossEpsilon: number;
}

/** How Theory plies enter the accuracy calculation: scored 100, or excluded (open point O2). */
export type TheoryAccuracyMode = 'score-100' | 'exclude';

export interface AccuracySettings {
  /** §3.5 step 11 — how Theory moves enter the accuracy denominator. */
  readonly theoryMode: TheoryAccuracyMode;
  /** §3.5 step 13 — sliding window size in plies; 'auto' = clamp(plies / 10, 2, 8). */
  readonly volatilityWindow: number | 'auto';
  /** Clamp of the per-window volatility weight. */
  readonly minVolatilityWeight: number;
  readonly maxVolatilityWeight: number;
  /** §3.5 step 14 — decimals of the final score. */
  readonly decimals: number;
}

/** Complete analysis configuration: engine, classification and accuracy sections. */
export interface AnalysisConfig {
  readonly engine: EngineSettings;
  readonly classification: ClassificationThresholds;
  readonly accuracy: AccuracySettings;
}

/** Default values from requirements §3.7 and the decisions in architecture §12. Deeply frozen. */
export const DEFAULT_ANALYSIS_CONFIG: AnalysisConfig = deepFreeze({
  engine: { multiPv: 2, depth: 16, moveTimeMs: null },
  classification: {
    winLossExcellent: 2,
    winLossOkay: 5,
    winLossInaccuracy: 10,
    winLossMistake: 20,
    criticalSecondMoveGap: 15,
    criticalMaxLoss: 1,
    criticalMinWinBefore: 15,
    criticalMaxWinBefore: 85,
    brilliantMaxWinBefore: 85,
    brilliantMinWinAfter: 40,
    brilliantMaxLoss: 2,
    brilliantMinMaterialLoss: 2,
    sacrificeMaxAdvantageCp: 400,
    missedMateBlunderBelow: 60,
    missedMateStillWinningCp: 500,
    allowedMateMinWinBefore: 20,
    decidedPositionWinPercent: 95,
    zeroLossEpsilon: 1e-9,
  },
  accuracy: {
    theoryMode: 'score-100',
    volatilityWindow: 'auto',
    minVolatilityWeight: 0.5,
    maxVolatilityWeight: 12,
    decimals: 1,
  },
});

/** Partial overrides per section, as accepted by `createAnalysisConfig`. */
export type AnalysisConfigOverrides = {
  readonly [K in keyof AnalysisConfig]?: Partial<AnalysisConfig[K]>;
};

/** Builds a validated, frozen config from defaults + overrides. */
export function createAnalysisConfig(
  overrides: AnalysisConfigOverrides = {},
  base: AnalysisConfig = DEFAULT_ANALYSIS_CONFIG,
): AnalysisConfig {
  const config: AnalysisConfig = {
    engine: { ...base.engine, ...overrides.engine },
    classification: { ...base.classification, ...overrides.classification },
    accuracy: { ...base.accuracy, ...overrides.accuracy },
  };
  assertValidConfig(config);
  return deepFreeze(config);
}

/** Throws `InvalidConfigError` when any invariant of the configuration is violated. */
export function assertValidConfig(config: AnalysisConfig): void {
  const { engine, classification: c, accuracy: a } = config;
  const fail = (msg: string): never => {
    throw new InvalidConfigError(msg);
  };

  if (!Number.isInteger(engine.multiPv) || engine.multiPv < 2)
    fail('engine.multiPv must be an integer >= 2');
  if (!Number.isInteger(engine.depth) || engine.depth < 1)
    fail('engine.depth must be a positive integer');
  if (engine.moveTimeMs !== null && engine.moveTimeMs <= 0)
    fail('engine.moveTimeMs must be > 0 or null');

  const ladder = [c.winLossExcellent, c.winLossOkay, c.winLossInaccuracy, c.winLossMistake];
  if (ladder.some((v, i) => v <= 0 || v > 100 || (i > 0 && v <= (ladder[i - 1] ?? 0)))) {
    fail(
      'ΔWin% thresholds must be strictly increasing within (0, 100]: excellent < okay < inaccuracy < mistake',
    );
  }
  const percents: [string, number][] = [
    ['criticalSecondMoveGap', c.criticalSecondMoveGap],
    ['criticalMaxLoss', c.criticalMaxLoss],
    ['criticalMinWinBefore', c.criticalMinWinBefore],
    ['criticalMaxWinBefore', c.criticalMaxWinBefore],
    ['brilliantMaxWinBefore', c.brilliantMaxWinBefore],
    ['brilliantMinWinAfter', c.brilliantMinWinAfter],
    ['brilliantMaxLoss', c.brilliantMaxLoss],
    ['missedMateBlunderBelow', c.missedMateBlunderBelow],
    ['allowedMateMinWinBefore', c.allowedMateMinWinBefore],
    ['decidedPositionWinPercent', c.decidedPositionWinPercent],
  ];
  for (const [name, v] of percents) {
    if (!(v >= 0 && v <= 100)) fail(`classification.${name} must be within [0, 100]`);
  }
  if (c.criticalMinWinBefore > c.criticalMaxWinBefore)
    fail('criticalMinWinBefore must be <= criticalMaxWinBefore');
  if (c.decidedPositionWinPercent <= 50) fail('decidedPositionWinPercent must be > 50');
  if (c.brilliantMinMaterialLoss <= 0) fail('brilliantMinMaterialLoss must be > 0');

  if (
    a.volatilityWindow !== 'auto' &&
    (!Number.isInteger(a.volatilityWindow) || a.volatilityWindow < 2)
  ) {
    fail("accuracy.volatilityWindow must be 'auto' or an integer >= 2");
  }
  if (a.minVolatilityWeight <= 0 || a.minVolatilityWeight > a.maxVolatilityWeight) {
    fail('accuracy volatility weights must satisfy 0 < min <= max');
  }
}

function deepFreeze<T>(obj: T): T {
  if (obj !== null && typeof obj === 'object') {
    for (const v of Object.values(obj)) deepFreeze(v);
    Object.freeze(obj);
  }
  return obj;
}
