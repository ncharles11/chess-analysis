import type { NamedRule } from '../types';

/**
 * §3.3 Step 1 — Theory.
 * IF isBookMove AND allPreviousInBook → { theory, 'book-move' } ; else null.
 * (Decision D11: once a player leaves book, no later ply of the game is Theory.)
 */
export const theoryRule: NamedRule = {
  name: 'theory',
  apply: ({ input }) =>
    input.isBookMove && input.allPreviousInBook
      ? { classification: 'theory', reason: 'book-move' }
      : null,
};
