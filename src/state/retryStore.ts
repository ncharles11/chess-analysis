import { create } from 'zustand';
import type { Classification, RetryItem, RetryScope } from '@/domain';

/** Outcome of one attempt, as shown in the retry panel. */
export interface RetryAttemptView {
  readonly san: string;
  readonly uci: string;
  readonly accepted: boolean;
  readonly classification: Classification;
  readonly deltaWin: number;
}

/**
 *  - playing:    waiting for the user's move;
 *  - evaluating: the engine is searching the attempt;
 *  - solved:     an accepted move was found;
 *  - revealed:   the user asked for the answer;
 *  - finished:   every position was visited.
 */
export type RetryPhase = 'playing' | 'evaluating' | 'solved' | 'revealed' | 'finished';
export type RetryResult = 'solved' | 'revealed' | 'skipped';

export interface RetryState {
  readonly active: boolean;
  readonly scope: RetryScope;
  readonly items: readonly RetryItem[];
  readonly index: number;
  readonly phase: RetryPhase;
  /** 0 = none, 1 = piece to move highlighted. */
  readonly hintLevel: 0 | 1;
  readonly attempts: readonly RetryAttemptView[];
  /** Result per retried ply index. */
  readonly results: Readonly<Record<number, RetryResult>>;
  readonly error: string | null;
  readonly actions: {
    start: (items: readonly RetryItem[], scope: RetryScope) => void;
    stop: () => void;
    evaluating: () => void;
    attempted: (attempt: RetryAttemptView) => void;
    failed: (message: string) => void;
    hint: () => void;
    reveal: () => void;
    next: () => void;
    goTo: (index: number) => void;
  };
}

const freshPosition = { phase: 'playing', hintLevel: 0, attempts: [], error: null } as const;

export const useRetryStore = create<RetryState>()((set) => ({
  active: false,
  scope: 'both',
  items: [],
  index: 0,
  ...freshPosition,
  results: {},
  actions: {
    start: (items, scope) =>
      set({ active: true, items, scope, index: 0, results: {}, ...freshPosition }),
    stop: () => set({ active: false, items: [], index: 0, results: {}, ...freshPosition }),
    evaluating: () => set({ phase: 'evaluating', error: null }),
    attempted: (attempt) =>
      set((s) => {
        const item = s.items[s.index];
        return {
          attempts: [...s.attempts, attempt],
          phase: attempt.accepted ? 'solved' : 'playing',
          results:
            attempt.accepted && item ? { ...s.results, [item.plyIndex]: 'solved' } : s.results,
        };
      }),
    failed: (message) => set({ phase: 'playing', error: message }),
    hint: () => set({ hintLevel: 1 }),
    reveal: () =>
      set((s) => {
        const item = s.items[s.index];
        const already = item ? s.results[item.plyIndex] : undefined;
        return {
          phase: 'revealed',
          results: item && !already ? { ...s.results, [item.plyIndex]: 'revealed' } : s.results,
        };
      }),
    next: () =>
      set((s) => {
        const item = s.items[s.index];
        const results =
          item && !s.results[item.plyIndex]
            ? { ...s.results, [item.plyIndex]: 'skipped' as const }
            : s.results;
        if (s.index + 1 >= s.items.length) return { results, phase: 'finished' };
        return { results, index: s.index + 1, ...freshPosition };
      }),
    goTo: (index) =>
      set((s) => (index >= 0 && index < s.items.length ? { index, ...freshPosition } : {})),
  },
}));
