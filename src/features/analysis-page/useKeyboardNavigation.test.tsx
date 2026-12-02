import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createManualGame, playManualMove } from '@/domain';
import { useAnalysisStore } from '@/state';
import { useKeyboardNavigation } from './useKeyboardNavigation';

function Harness() {
  useKeyboardNavigation();
  return <input aria-label="field" />;
}

const press = (key: string, target: EventTarget = window, init: KeyboardEventInit = {}) =>
  target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, ...init }));
const cursor = () => useAnalysisStore.getState().cursor;

describe('useKeyboardNavigation (§2.4)', () => {
  beforeEach(() => {
    let game = createManualGame();
    for (const [from, to] of [
      ['e2', 'e4'],
      ['e7', 'e5'],
      ['g1', 'f3'],
    ] as const) {
      game = playManualMove(game, game.plies.length, { from, to })!;
    }
    useAnalysisStore.getState().actions.loadGame(game);
    render(<Harness />);
  });
  afterEach(() => {
    cleanup();
    useAnalysisStore.getState().actions.clearGame();
  });

  it('arrows step, Home / End jump (events targeting window do not throw)', () => {
    press('End');
    expect(cursor()).toBe(3);
    press('ArrowLeft');
    expect(cursor()).toBe(2);
    press('Home');
    expect(cursor()).toBe(0);
    press('ArrowRight');
    expect(cursor()).toBe(1);
  });

  it('F flips the board', () => {
    press('f');
    expect(useAnalysisStore.getState().orientation).toBe('black');
    press('F');
    expect(useAnalysisStore.getState().orientation).toBe('white');
  });

  it('ignores keys typed in a field and keys with a modifier', () => {
    const input = document.querySelector('input')!;
    press('End', input);
    expect(cursor()).toBe(0);
    press('End', window, { metaKey: true });
    expect(cursor()).toBe(0);
  });
});
