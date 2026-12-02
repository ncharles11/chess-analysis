import { describe, expect, it } from 'vitest';
import { cp, makeConfig, makeInput, mate } from '@tests/helpers/factories';
import { CLASSIFICATION_PIPELINE, classifyMove } from './pipeline';
import { thresholdRule } from './rules';
import type { ClassificationInput, ClassificationPipeline, NamedRule } from './types';

describe('classification pipeline structure (§3.3)', () => {
  it('pipeline order matches §3.3', () => {
    expect(CLASSIFICATION_PIPELINE.map((r) => r.name)).toEqual([
      'theory',
      'mate-edge-cases',
      'brilliant',
      'critical',
      'best',
      'win-loss-threshold',
    ]);
  });

  it('first matching rule wins and later rules are not evaluated', () => {
    const calls: string[] = [];
    const spy = (name: string, hit: boolean): NamedRule => ({
      name,
      apply: () => {
        calls.push(name);
        return hit ? { classification: 'critical', reason: 'only-move' } : null;
      },
    });
    const pipeline: ClassificationPipeline = [
      spy('a', false),
      spy('b', true),
      spy('c', true),
      thresholdRule,
    ];
    const result = classifyMove(makeInput(), makeConfig(), pipeline);
    expect(result).toMatchObject({ classification: 'critical', decidedBy: 'b' });
    expect(calls).toEqual(['a', 'b']);
  });

  it('falls through to the total threshold rule', () => {
    const pipeline: ClassificationPipeline = [{ name: 'never', apply: () => null }, thresholdRule];
    const result = classifyMove(makeInput(), makeConfig(), pipeline);
    expect(result.decidedBy).toBe('win-loss-threshold');
    expect(result.metrics.deltaWin).toBe(0);
  });
});

const config = makeConfig();
const classify = (overrides: Partial<ClassificationInput>) =>
  classifyMove(makeInput(overrides), config);

/** 13.Rxd7 from the Opera Game: a validated 2-point sacrifice (see sacrifice.test.ts). */
const rxd7 = (overrides: Partial<ClassificationInput> = {}): Partial<ClassificationInput> => ({
  ply: 24,
  color: 'w',
  fenBefore: '3rkb1r/p2nqppp/5n2/1B2p1B1/4P3/1Q6/PPP2PPP/2KR3R w k - 3 13',
  fenAfter: '3rkb1r/p2Rqppp/5n2/1B2p1B1/4P3/1Q6/PPP2PPP/2K4R b k - 0 13',
  movePlayed: 'd1d7',
  legalMovesCount: 44,
  best1: { move: 'd1d7', eval: cp(150) },
  best2: { move: 'b3b5', eval: cp(120) },
  evalAfter: cp(150),
  ...overrides,
});

/** 16.Qb8+ from the Opera Game: a queen offer that keeps a forced mate. */
const qb8 = (overrides: Partial<ClassificationInput> = {}): Partial<ClassificationInput> => ({
  ply: 30,
  color: 'w',
  fenBefore: '4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 0 16',
  fenAfter: '1Q2kb1r/p2n1ppp/4q3/4p1B1/4P3/8/PPP2PPP/2KR4 b k - 1 16',
  movePlayed: 'b3b8',
  legalMovesCount: 39,
  best1: { move: 'b3b8', eval: mate(2) },
  best2: { move: 'd1d7', eval: cp(900) },
  evalAfter: mate(1),
  ...overrides,
});

describe('Step 1 — Theory', () => {
  it('book move with all previous plies in book → theory', () => {
    expect(classify({ isBookMove: true, allPreviousInBook: true })).toMatchObject({
      classification: 'theory',
      reason: 'book-move',
      decidedBy: 'theory',
    });
  });

  it('book move after an out-of-book ply → NOT theory (falls through)', () => {
    const result = classify({ isBookMove: true, allPreviousInBook: false });
    expect(result.classification).not.toBe('theory');
    expect(result.decidedBy).toBe('best');
  });
});

describe('Step 2 — forced mate & edge cases', () => {
  it('mate kept and shortened (M5 → M4 after move) → best', () => {
    const result = classify({
      best1: { move: 'd2d4', eval: mate(5) },
      evalAfter: mate(4),
    });
    expect(result).toMatchObject({
      classification: 'best',
      reason: 'mate-kept-optimal',
      decidedBy: 'mate-edge-cases',
    });
  });

  it('mate kept but slower (M3 → M5) and not engine move → excellent', () => {
    expect(classify({ best1: { move: 'd2d4', eval: mate(3) }, evalAfter: mate(5) })).toMatchObject({
      classification: 'excellent',
      reason: 'mate-kept-slower',
    });
  });

  it('mate kept by the engine move is best even if the search reports a longer mate (D3)', () => {
    expect(classify({ best1: { move: 'e2e4', eval: mate(3) }, evalAfter: mate(4) })).toMatchObject({
      classification: 'best',
      reason: 'mate-kept-optimal',
    });
  });

  it('missed mate, Win% after < 60 → blunder', () => {
    expect(classify({ best1: { move: 'd2d4', eval: mate(3) }, evalAfter: cp(50) })).toMatchObject({
      classification: 'blunder',
      reason: 'missed-mate',
    });
  });

  it('missed mate, still >= +500 cp → inaccuracy (D4)', () => {
    expect(classify({ best1: { move: 'd2d4', eval: mate(3) }, evalAfter: cp(500) })).toMatchObject({
      classification: 'inaccuracy',
      reason: 'missed-mate-capped',
    });
  });

  it('missed mate, Win% after in [60, 86) → mistake (D4)', () => {
    // cp 200 → Win% ≈ 67.6.
    expect(classify({ best1: { move: 'd2d4', eval: mate(3) }, evalAfter: cp(200) })).toMatchObject({
      classification: 'mistake',
      reason: 'missed-mate-capped',
    });
  });

  it('allowed mate from a non-lost position (Win% before > 20) → blunder', () => {
    expect(classify({ best1: { move: 'd2d4', eval: cp(0) }, evalAfter: mate(-2) })).toMatchObject({
      classification: 'blunder',
      reason: 'allowed-mate',
      decidedBy: 'mate-edge-cases',
    });
  });

  it('allowed mate from an already lost position (Win% before <= 20) → falls through to thresholds', () => {
    // cp −500 → Win% ≈ 13.7; allowing mate costs 13.7 points → Mistake by the table.
    const result = classify({ best1: { move: 'd2d4', eval: cp(-500) }, evalAfter: mate(-4) });
    expect(result).toMatchObject({ classification: 'mistake', decidedBy: 'win-loss-threshold' });
  });

  it('property (D6): with both Win% > 95 (or both < 5) the result is never blunder', () => {
    // Deterministic LCG so the property test is reproducible.
    let seed = 42;
    const random = () => {
      seed = (seed * 1_664_525 + 1_013_904_223) % 2 ** 32;
      return seed / 2 ** 32;
    };
    const decidedEval = (sign: 1 | -1) =>
      random() < 0.3
        ? mate(sign * (1 + Math.floor(random() * 10)))
        : cp(sign * (810 + random() * 3000));

    for (let i = 0; i < 500; i++) {
      const sign = random() < 0.5 ? 1 : -1;
      const before = decidedEval(sign);
      const after = decidedEval(sign);
      const isEngineMove = random() < 0.5;
      const result = classify({
        best1: { move: isEngineMove ? 'e2e4' : 'd2d4', eval: before },
        best2: { move: 'g1f3', eval: decidedEval(sign) },
        evalAfter: after,
      });
      const band = config.classification.decidedPositionWinPercent;
      const bothDecided =
        (before.winPercent > band && after.winPercent > band) ||
        (before.winPercent < 100 - band && after.winPercent < 100 - band);
      expect(bothDecided).toBe(true);
      expect(result.classification).not.toBe('blunder');
    }
  });
});

describe('Step 3 — Brilliant', () => {
  it('validated sacrifice, best move, Win% before < 85, after >= 40, >1 legal move → brilliant', () => {
    expect(classify(rxd7())).toMatchObject({
      classification: 'brilliant',
      reason: 'sacrifice',
      decidedBy: 'brilliant',
    });
  });

  it('same sacrifice when already winning (Win% before >= 85) → not brilliant', () => {
    // cp 150 → Win% ≈ 63.5; lowering the bar to 60 shows the Win% condition alone blocks it.
    expect(classify(rxd7()).classification).toBe('brilliant');
    const blocked = classifyMove(makeInput(rxd7()), makeConfig({ brilliantMaxWinBefore: 60 }));
    expect(blocked.classification).toBe('best');
    // And with the default config, an eval of +600 (Win% ≈ 90) is never Brilliant.
    expect(
      classify(rxd7({ best1: { move: 'd1d7', eval: cp(600) }, evalAfter: cp(600) })).classification,
    ).toBe('best');
  });

  it('sacrifice leaving a lost position (Win% after < 40) → not brilliant', () => {
    const result = classify(
      rxd7({ best1: { move: 'd1d7', eval: cp(-100) }, best2: null, evalAfter: cp(-120) }),
    );
    expect(result.metrics.winAfter).toBeLessThan(40);
    expect(result.classification).toBe('best');
  });

  it('only legal move → not brilliant', () => {
    expect(classify(rxd7({ legalMovesCount: 1, best2: null })).classification).toBe('best');
  });

  it('ΔWin% > 2 → not brilliant', () => {
    // cp 200 → 67.6 vs cp 150 → 63.5: ΔWin% ≈ 4.1 → Okay by the table.
    const result = classify(rxd7({ best1: { move: 'b3b5', eval: cp(200) } }));
    expect(result.metrics.deltaWin).toBeGreaterThan(2);
    expect(result.classification).toBe('okay');
  });
});

describe('Step 4 — Critical', () => {
  it('best move with gap to 2nd >= 15 and Win% before in [15, 85] → critical', () => {
    expect(
      classify({
        best1: { move: 'e2e4', eval: cp(100) },
        best2: { move: 'd2d4', eval: cp(-150) },
        evalAfter: cp(100),
      }),
    ).toMatchObject({ classification: 'critical', reason: 'only-move', decidedBy: 'critical' });
  });

  it('gap < 15 → not critical (→ best)', () => {
    const result = classify({
      best1: { move: 'e2e4', eval: cp(100) },
      best2: { move: 'd2d4', eval: cp(0) },
      evalAfter: cp(100),
    });
    expect(result.metrics.secondMoveGap).toBeLessThan(15);
    expect(result.classification).toBe('best');
  });

  it('Win% before > 85 → not critical', () => {
    const result = classify({
      best1: { move: 'e2e4', eval: cp(600) },
      best2: { move: 'd2d4', eval: cp(50) },
      evalAfter: cp(600),
    });
    expect(result.metrics.secondMoveGap).toBeGreaterThanOrEqual(15);
    expect(result.classification).toBe('best');
  });

  it('saving a forced mate (best2 is mate against) → critical even outside [15, 85]', () => {
    expect(
      classify({
        best1: { move: 'e2e4', eval: cp(600) },
        best2: { move: 'd2d4', eval: mate(-2) },
        evalAfter: cp(600),
      }).classification,
    ).toBe('critical');
  });

  it('only one legal move (best2 null) → not critical', () => {
    expect(
      classify({ legalMovesCount: 1, best1: { move: 'e2e4', eval: cp(100) }, best2: null })
        .classification,
    ).toBe('best');
  });

  it('non-best move within ΔWin% <= 1 and gap >= 15 → critical', () => {
    const result = classify({
      best1: { move: 'd2d4', eval: cp(100) },
      best2: { move: 'g1f3', eval: cp(-150) },
      evalAfter: cp(98),
    });
    expect(result.metrics.isBestMove).toBe(false);
    expect(result.classification).toBe('critical');
  });
});

describe('Step 5 — Best', () => {
  it('move == best_move_1 → best', () => {
    expect(classify({})).toMatchObject({ classification: 'best', reason: 'engine-best' });
  });

  it('different move but ΔWin% == 0 (transposition / equal eval) → best', () => {
    expect(classify({ best1: { move: 'd2d4', eval: cp(30) }, evalAfter: cp(30) })).toMatchObject({
      classification: 'best',
      reason: 'zero-loss',
    });
    // A search that finds the move BETTER than eval_1 also floors ΔWin% at 0.
    expect(classify({ best1: { move: 'd2d4', eval: cp(30) }, evalAfter: cp(45) }).reason).toBe(
      'zero-loss',
    );
  });
});

describe('Precedence across steps', () => {
  it('a book move that is also a sacrifice → theory (step 1 before step 3)', () => {
    expect(classify(rxd7({ isBookMove: true, allPreviousInBook: true })).classification).toBe(
      'theory',
    );
  });

  it('a sacrifice that is also the only move → brilliant (step 3 before step 4)', () => {
    const result = classify(rxd7({ best2: { move: 'b3b5', eval: cp(-200) } }));
    expect(result.metrics.secondMoveGap).toBeGreaterThanOrEqual(15);
    expect(result.classification).toBe('brilliant');
  });

  it('a sacrifice that keeps a forced mate → best, not brilliant (step 2 before step 3, D15)', () => {
    expect(classify(qb8())).toMatchObject({
      classification: 'best',
      reason: 'mate-kept-optimal',
      decidedBy: 'mate-edge-cases',
    });
  });
});
