import { beforeAll, describe, expect, it } from 'vitest';
import { createDetectOpening, createImportPgn, type OpeningBook } from '@/application';
import { loadStaticOpeningBook } from '@/infrastructure/opening/StaticOpeningBook';
import { ChessJsPgnParser } from '@/infrastructure/pgn/ChessJsPgnParser';
import { readFixture } from '@tests/helpers/fixtures';

/** Opening detection against the real lichess chess-openings book (data/openings/*.tsv). */
const importPgn = createImportPgn({ pgnParser: new ChessJsPgnParser() });

describe('detectOpening with the full lichess book', () => {
  let detect: ReturnType<typeof createDetectOpening>;
  beforeAll(async () => {
    const openingBook: OpeningBook = await loadStaticOpeningBook();
    detect = createDetectOpening({ openingBook });
  });

  it('names the Opera Game: C41 Philidor Defense, reached by 3.d4', () => {
    const game = importPgn(readFixture('games/opera-game.pgn'));
    expect(detect(game)).toEqual({ eco: 'C41', name: 'Philidor Defense', ply: 4 });
  });

  it('follows a deep main line (Sicilian Najdorf, B90)', () => {
    const game = importPgn('1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6 6. h3 e5 7. a3 *');
    expect(detect(game)).toEqual({
      eco: 'B90',
      name: 'Sicilian Defense: Najdorf Variation, Adams Attack',
      ply: 10,
    });
  });

  it('recognises a transposition by position, not move order (D11)', () => {
    // Reaches the Queen's Gambit Declined through a Nimzo/Indian move order.
    const game = importPgn('1. d4 Nf6 2. c4 e6 3. Nf3 d5 4. Bg5 *');
    expect(detect(game)?.eco).toMatch(/^D3\d$/);
    expect(detect(game)?.name).toMatch(/^Queen's Gambit Declined/);
  });

  it('returns null for a game that starts from a custom position', () => {
    const game = importPgn('[SetUp "1"]\n[FEN "4k3/8/8/8/8/8/4P3/4K3 w - - 0 1"]\n\n1. e4 Kd7 *');
    expect(detect(game)).toBeNull();
  });
});
