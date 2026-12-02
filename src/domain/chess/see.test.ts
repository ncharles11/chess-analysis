import { describe, expect, it } from 'vitest';
import { attackedPieces, staticExchangeEvaluation } from './see';

describe('staticExchangeEvaluation (§3.4 step 8)', () => {
  it('undefended knight attacked by a pawn → loses 3', () => {
    expect(staticExchangeEvaluation('4k3/8/4p3/3N4/8/8/8/4K3 b - - 0 1', 'd5', 'w')).toBe(3);
  });

  it('knight defended by a pawn, attacked by a pawn → loses 2 (PxN, PxP = 3 − 1)', () => {
    expect(staticExchangeEvaluation('4k3/8/4p3/3N4/2P5/8/8/4K3 b - - 0 1', 'd5', 'w')).toBe(2);
  });

  it('rook attacked by a bishop, defended once → loses 2 (the exchange)', () => {
    expect(staticExchangeEvaluation('4k3/8/1b6/8/3R4/2P5/8/4K3 b - - 0 1', 'd4', 'w')).toBe(2);
  });

  it('queen attacked by a pawn, defended → loses 8', () => {
    expect(staticExchangeEvaluation('4k3/8/4p3/3Q4/2P5/8/8/4K3 b - - 0 1', 'd5', 'w')).toBe(8);
  });

  it('x-ray: doubled rooks behind each other are counted after the front rook captures', () => {
    // Nd4 defended once by Rd1, attacked by Rd7 with Rd8 behind it: RxN, RxR, RxR → −3.
    expect(staticExchangeEvaluation('3r3k/3r4/8/8/3N4/8/8/3R3K b - - 0 1', 'd4', 'w')).toBe(3);
    // Without the x-ray rook, RxN RxR loses the exchange for Black, so Black does not capture.
    expect(staticExchangeEvaluation('7k/3r4/8/8/3N4/8/8/3R3K b - - 0 1', 'd4', 'w')).toBe(0);
  });

  it('king only captures last, never into a defended square', () => {
    // Kg3 attacks Nf2, but Rf1 defends it → the king cannot capture.
    expect(staticExchangeEvaluation('8/8/8/8/8/6k1/5N2/K4R2 b - - 0 1', 'f2', 'w')).toBe(0);
    // Same knight undefended → the king takes it.
    expect(staticExchangeEvaluation('8/8/8/8/8/6k1/5N2/K7 b - - 0 1', 'f2', 'w')).toBe(3);
    // ...exf2 Rxf2 Kxf2: the king joins LAST, once the rook is gone → N lost for nothing.
    expect(staticExchangeEvaluation('8/8/8/8/8/4p1k1/5N2/K4R2 b - - 0 1', 'f2', 'w')).toBe(3);
  });

  it('returns 0 for an empty square or a piece not attacked', () => {
    const fen = '4k3/8/4p3/3N4/8/8/8/R3K3 b - - 0 1';
    expect(staticExchangeEvaluation(fen, 'h4', 'w')).toBe(0);
    expect(staticExchangeEvaluation(fen, 'a1', 'w')).toBe(0);
    // A piece of the other colour is not "defended" by `defender`.
    expect(staticExchangeEvaluation(fen, 'e6', 'w')).toBe(0);
  });
});

describe('attackedPieces', () => {
  it('lists every non-king piece of the colour attacked by the opponent', () => {
    // Nd5 and Pf5 hit by ...e6, Bb2 hit by Rb8, Ra1 safe, Ke1 in check by Bh4 (excluded).
    const fen = '1r5k/8/4p3/3N1P2/7b/8/1B6/R3K3 b - - 0 1';
    expect(attackedPieces(fen, 'w').sort()).toEqual(['b2', 'd5', 'f5']);
  });
});
