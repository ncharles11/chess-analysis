import { describe, expect, it } from 'vitest';
import { DEFAULT_ANALYSIS_CONFIG } from '../../config/analysisConfig';
import { classifyByWinLoss } from './thresholdRule';

const t = DEFAULT_ANALYSIS_CONFIG.classification;

describe('classifyByWinLoss (§3.3 step 6)', () => {
  it.each([
    [0.01, 'excellent'],
    [1.99, 'excellent'],
    [2, 'okay'],
    [4.99, 'okay'],
    [5, 'inaccuracy'],
    [9.99, 'inaccuracy'],
    [10, 'mistake'],
    [19.99, 'mistake'],
    [20, 'blunder'],
    [87, 'blunder'],
  ] as const)('ΔWin% %f → %s (lower bound inclusive)', (delta, expected) => {
    expect(classifyByWinLoss(delta, t)).toBe(expected);
  });

  it('honours custom thresholds', () => {
    expect(classifyByWinLoss(3, { ...t, winLossExcellent: 4, winLossOkay: 6 })).toBe('excellent');
  });
});
