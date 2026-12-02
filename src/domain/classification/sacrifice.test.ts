import { Chess, DEFAULT_POSITION } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { attackedPieces } from '../chess/see';
import { DEFAULT_ANALYSIS_CONFIG } from '../config/analysisConfig';
import { detectSacrifice, type SacrificeInput } from './sacrifice';

/*
 * Reference positions from the Opera Game (tests/fixtures/games/opera-game.pgn):
 *  - 10. Nxb5   knight takes pawn; b5 is defended by Bc4 AND Qb3, so the exchange is
 *               ...cxb5 Bxb5: SEE = 3 − 1 = 2, minus the pawn captured by the move = 1.
 *               NOTE: architecture.md D9 quotes "3 − 1 = 2" for this move, which forgets the
 *               bishop's recapture. With a correct SEE the net loss is 1 < 2, so 10.Nxb5 is
 *               NOT a sacrifice under the default BRILLIANT_MIN_MATERIAL_LOSS.
 *  - 13. Rxd7   rook takes knight on d7 (Nf6/Rd8/Qe7/Ke8 vs Bb5): SEE = 5, minus the knight = 2.
 *  - 16. Qb8+   queen offered on b8, taken by Nxb8 → loss 9. White already has a forced mate,
 *               so §3.3 Step 2 classifies it Best BEFORE the Brilliant check (D15 / O1), and
 *               §3.4 step 10 (> +400 cp) filters it anyway — pinned below.
 */
const OPERA = {
  nxb5: {
    before: 'rn2kb1r/p3qppp/2p2n2/1p2p1B1/2B1P3/1QN5/PPP2PPP/R3K2R w KQkq - 0 10',
    after: 'rn2kb1r/p3qppp/2p2n2/1N2p1B1/2B1P3/1Q6/PPP2PPP/R3K2R b KQkq - 0 10',
    move: 'c3b5',
  },
  rxd7: {
    before: '3rkb1r/p2nqppp/5n2/1B2p1B1/4P3/1Q6/PPP2PPP/2KR3R w k - 3 13',
    after: '3rkb1r/p2Rqppp/5n2/1B2p1B1/4P3/1Q6/PPP2PPP/2K4R b k - 0 13',
    move: 'd1d7',
  },
  qb8: {
    before: '4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 0 16',
    after: '1Q2kb1r/p2n1ppp/4q3/4p1B1/4P3/8/PPP2PPP/2KR4 b k - 1 16',
    move: 'b3b8',
  },
} as const;

const thresholds = DEFAULT_ANALYSIS_CONFIG.classification;

/** Plays UCI moves from a FEN and returns the before/after FENs of the LAST move. */
function playLine(start: string, moves: readonly string[]): { before: string; after: string } {
  const chess = new Chess(start);
  let before = start;
  for (const uci of moves) {
    before = chess.fen();
    chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4) });
  }
  return { before, after: chess.fen() };
}

const sacrificeInput = (
  position: { before: string; after: string; move: string },
  overrides: Partial<SacrificeInput> = {},
): SacrificeInput => ({
  fenBefore: position.before,
  fenAfter: position.after,
  movePlayed: position.move,
  mover: 'w',
  deltaWin: 0,
  evalBeforeCp: 150,
  ...overrides,
});

describe('detectSacrifice (§3.4)', () => {
  it('step 7: no exposed piece → rejectedBecause no-exposed-piece', () => {
    const nf3 = { ...playLine(DEFAULT_POSITION, ['g1f3']), move: 'g1f3' };
    expect(detectSacrifice(sacrificeInput(nf3), thresholds)).toMatchObject({
      isSacrifice: false,
      rejectedBecause: 'no-exposed-piece',
      exposedSquares: [],
    });
  });

  it('step 8: SEE loss below brilliantMinMaterialLoss (2) → loss-below-threshold', () => {
    // 10.Nxb5: knight for two pawns → net loss 1 (see header note).
    expect(detectSacrifice(sacrificeInput(OPERA.nxb5), thresholds)).toMatchObject({
      isSacrifice: false,
      materialLoss: 1,
      exposedSquares: ['b5'],
      rejectedBecause: 'loss-below-threshold',
    });
  });

  it('step 8: net loss subtracts the material captured by the move itself (Rxd7: 5 − 3 = 2; Nxb5: 2 − 1 = 1)', () => {
    expect(detectSacrifice(sacrificeInput(OPERA.rxd7), thresholds)).toEqual({
      isSacrifice: true,
      materialLoss: 2,
      exposedSquares: ['d7'],
      rejectedBecause: null,
    });
    expect(detectSacrifice(sacrificeInput(OPERA.nxb5), thresholds).materialLoss).toBe(1);
    // A lower threshold turns 10.Nxb5 into a sacrifice: the rule honours the config.
    expect(
      detectSacrifice(sacrificeInput(OPERA.nxb5), { ...thresholds, brilliantMinMaterialLoss: 1 })
        .isSacrifice,
    ).toBe(true);
  });

  it('step 9: deltaWin > brilliantMaxLoss → not-tactically-justified', () => {
    expect(
      detectSacrifice(sacrificeInput(OPERA.rxd7, { deltaWin: 2.01 }), thresholds).rejectedBecause,
    ).toBe('not-tactically-justified');
    expect(
      detectSacrifice(sacrificeInput(OPERA.rxd7, { deltaWin: 2 }), thresholds).isSacrifice,
    ).toBe(true);
  });

  it('step 10: promotion moves are excluded', () => {
    const promotion = {
      before: '8/4P3/8/8/8/8/8/k6K w - - 0 1',
      after: '4Q3/8/8/8/8/8/8/k6K b - - 0 1',
      move: 'e7e8q',
    };
    expect(detectSacrifice(sacrificeInput(promotion), thresholds).rejectedBecause).toBe(
      'promotion',
    );
  });

  it('step 10: immediate equal trades are excluded (BxN recaptured by pawn)', () => {
    // Ruy Lopez Exchange: 1.e4 e5 2.Nf3 Nc6 3.Bb5 a6 4.Bxc6 — the bishop is hit by b7/d7.
    const bxc6 = {
      ...playLine(DEFAULT_POSITION, ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5', 'a7a6', 'b5c6']),
      move: 'b5c6',
    };
    expect(detectSacrifice(sacrificeInput(bxc6), thresholds)).toMatchObject({
      isSacrifice: false,
      materialLoss: 0,
      rejectedBecause: 'equal-trade',
    });
  });

  it('step 10: evalBeforeCp > sacrificeMaxAdvantageCp (+400) → already-decisive', () => {
    // 16.Qb8+ with White already mating (mate cp ≈ +9 980).
    expect(
      detectSacrifice(sacrificeInput(OPERA.qb8, { evalBeforeCp: 9_980 }), thresholds)
        .rejectedBecause,
    ).toBe('already-decisive');
    // Same queen offer below the threshold IS a 9-point sacrifice.
    expect(
      detectSacrifice(sacrificeInput(OPERA.qb8, { evalBeforeCp: 400 }), thresholds),
    ).toMatchObject({ isSacrifice: true, materialLoss: 9 });
  });

  it('pawns are never exposed pieces (decision D8)', () => {
    // 1.e4 e5 2.d4: the d4 pawn is attacked by e5 but is not an "exposed piece".
    const d4 = { ...playLine(DEFAULT_POSITION, ['e2e4', 'e7e5', 'd2d4']), move: 'd2d4' };
    expect(attackedPieces(d4.after, 'w')).toEqual(['d4']);
    expect(detectSacrifice(sacrificeInput(d4), thresholds).rejectedBecause).toBe(
      'no-exposed-piece',
    );
  });
});
