import { describe, expect, it } from 'vitest';
import type { Fen, GameRecord, PlyRecord } from '@/domain';
import type { OpeningBook } from '../ports/OpeningBook';
import { createDetectOpening } from './detectOpening';

const ply = (index: number, fenAfter: Fen): PlyRecord => ({
  index,
  moveNumber: Math.floor(index / 2) + 1,
  color: index % 2 === 0 ? 'w' : 'b',
  san: `m${index}`,
  uci: 'e2e4',
  fenBefore: `before-${index}`,
  fenAfter,
  legalMovesCount: 20,
  clockMs: null,
});

const gameOf = (...fens: Fen[]): GameRecord => ({
  id: 'g',
  source: 'pgn',
  headers: {},
  white: { name: 'W', rating: null, title: null },
  black: { name: 'B', rating: null, title: null },
  result: '*',
  initialFen: 'start',
  plies: fens.map((fen, i) => ply(i, fen)),
});

/** A: named, B: book but unnamed, C: named, X: out of book. */
const book: OpeningBook = {
  isBookPosition: (fen) => ['A', 'B', 'C'].includes(fen),
  lookup: (fen) =>
    fen === 'A'
      ? { eco: 'A00', name: 'First' }
      : fen === 'C'
        ? { eco: 'C00', name: 'Third' }
        : null,
};
const detect = createDetectOpening({ openingBook: book });

describe('detectOpening (stub book)', () => {
  it('keeps the LAST named position while the game stays in book', () => {
    expect(detect(gameOf('A', 'B', 'C', 'X'))).toEqual({ eco: 'C00', name: 'Third', ply: 2 });
  });

  it('an unnamed book position keeps the previous name', () => {
    expect(detect(gameOf('A', 'B', 'X'))).toEqual({ eco: 'A00', name: 'First', ply: 0 });
  });

  it('stops at the first out-of-book ply, like the Theory rule (named positions after it are ignored)', () => {
    expect(detect(gameOf('A', 'X', 'C'))).toEqual({ eco: 'A00', name: 'First', ply: 0 });
  });

  it('returns null when no named position is reached', () => {
    expect(detect(gameOf('X', 'A'))).toBeNull();
    expect(detect(gameOf())).toBeNull();
  });
});
