import { describe, expect, it } from 'vitest';
import type { GameAnalysis, GameRecord } from '@/domain';
import { emptyCounts } from '@/domain';
import { buildReportCardModel } from './reportCard';

const game = {
  white: { name: 'Paul Morphy', rating: null, title: null },
  black: { name: 'Duke Karl / Count Isouard', rating: 1900, title: 'GM' },
  result: '1-0',
  headers: { Event: 'Paris' },
} as unknown as GameRecord;

const analysis = {
  whiteWinCurve: [50, 60, 100],
  summary: {
    w: { accuracy: 92.04, counts: { ...emptyCounts(), best: 10 } },
    b: { accuracy: 55, counts: emptyCounts() },
  },
} as unknown as GameAnalysis;

describe('report card model', () => {
  it('formats players, accuracies (1 decimal), result, opening and the curve', () => {
    const model = buildReportCardModel(game, analysis, {
      eco: 'C41',
      name: 'Philidor Defense',
      ply: 4,
    });
    expect(model).toMatchObject({
      white: { label: 'Paul Morphy', accuracy: '92.0' },
      black: { label: 'GM Duke Karl / Count Isouard (1900)', accuracy: '55.0' },
      result: '1-0',
      opening: 'C41 · Philidor Defense',
      event: 'Paris',
      whiteWinCurve: [50, 60, 100],
    });
    expect(model.white.counts.best).toBe(10);
  });

  it('builds a file-system-safe file name and omits a missing opening / "?" event', () => {
    const model = buildReportCardModel({ ...game, headers: { Event: '?' } }, analysis, null);
    expect(model.fileName).toBe('review-paul-morphy-vs-duke-karl-count-isouard.png');
    expect(model.opening).toBeNull();
    expect(model.event).toBeNull();
  });
});
