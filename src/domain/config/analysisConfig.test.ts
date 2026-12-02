import { describe, expect, it } from 'vitest';
import { InvalidConfigError } from '../common/errors';
import { DEFAULT_ANALYSIS_CONFIG, createAnalysisConfig } from './analysisConfig';

describe('DEFAULT_ANALYSIS_CONFIG (§3.7)', () => {
  it('matches the spec defaults', () => {
    const { engine, classification: c } = DEFAULT_ANALYSIS_CONFIG;
    expect(engine.multiPv).toBe(2);
    expect([c.winLossExcellent, c.winLossOkay, c.winLossInaccuracy, c.winLossMistake]).toEqual([
      2, 5, 10, 20,
    ]);
    expect(c.criticalSecondMoveGap).toBe(15);
    expect(c.brilliantMaxWinBefore).toBe(85);
    expect(c.brilliantMinWinAfter).toBe(40);
    expect(c.brilliantMinMaterialLoss).toBe(2);
  });

  it('is deeply frozen', () => {
    expect(Object.isFrozen(DEFAULT_ANALYSIS_CONFIG.classification)).toBe(true);
  });
});

describe('createAnalysisConfig', () => {
  it('merges overrides per section', () => {
    const cfg = createAnalysisConfig({
      engine: { depth: 20 },
      accuracy: { theoryMode: 'exclude' },
    });
    expect(cfg.engine).toEqual({ ...DEFAULT_ANALYSIS_CONFIG.engine, depth: 20 });
    expect(cfg.accuracy.theoryMode).toBe('exclude');
    expect(cfg.classification).toEqual(DEFAULT_ANALYSIS_CONFIG.classification);
  });

  it.each([
    ['multiPv < 2', { engine: { multiPv: 1 } }],
    ['non-increasing thresholds', { classification: { winLossOkay: 1 } }],
    ['percent out of range', { classification: { brilliantMinWinAfter: 140 } }],
    ['critical band inverted', { classification: { criticalMinWinBefore: 90 } }],
    ['bad window', { accuracy: { volatilityWindow: 1 } }],
  ])('rejects %s', (_label, overrides) => {
    expect(() => createAnalysisConfig(overrides)).toThrow(InvalidConfigError);
  });
});
