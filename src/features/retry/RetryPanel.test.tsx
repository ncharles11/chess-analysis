import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { RetryItem } from '@/domain';
import { useRetryStore } from '@/state';
import { RetryPanel } from './RetryPanel';

const FEN = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
const item = (plyIndex: number): RetryItem => ({
  plyIndex,
  color: 'b',
  moveNumber: 1,
  fenBefore: FEN,
  playedSan: 'f6',
  playedUci: 'f7f6',
  classification: 'mistake',
  bestMoveUci: 'e7e5',
  bestMoveSan: 'e5',
  bestEval: { cp: -30, mateFor: null, mateAgainst: null, winPercent: 47 },
  bestPv: ['e7e5', 'g1f3'],
});

describe('<RetryPanel>', () => {
  afterEach(() => {
    cleanup();
    useRetryStore.getState().actions.stop();
  });

  it('gives feedback on a rejected attempt, reveals the answer and finishes', () => {
    useRetryStore.getState().actions.start([item(1), item(5)], 'b');
    render(<RetryPanel />);
    expect(screen.getByText(/Position 1 of 2/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Hint' }));
    expect(useRetryStore.getState().hintLevel).toBe(1);

    act(() => {
      useRetryStore.getState().actions.attempted({
        san: 'a6',
        uci: 'a7a6',
        accepted: false,
        classification: 'inaccuracy',
        deltaWin: 6.5,
      });
    });
    expect(screen.getByText(/a6 is not good enough: Inaccuracy/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Show answer' }));
    expect(screen.getByText('e5 Nf3')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Next position' }));

    act(() => {
      useRetryStore.getState().actions.attempted({
        san: 'e5',
        uci: 'e7e5',
        accepted: true,
        classification: 'best',
        deltaWin: 0,
      });
    });
    expect(screen.getByText(/e5 works \(Best\)/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Finish' }));
    expect(screen.getByText(/You found a good move in 1 of 2 positions/)).toBeTruthy();
    expect(useRetryStore.getState().results).toEqual({ 1: 'revealed', 5: 'solved' });
  });

  it('says so when there is nothing to retry', () => {
    useRetryStore.getState().actions.start([], 'w');
    render(<RetryPanel />);
    expect(screen.getByText(/No Mistake or Blunder to retry/)).toBeTruthy();
  });
});
