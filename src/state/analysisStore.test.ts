import { beforeEach, describe, expect, it } from 'vitest';
import { createManualGame, playManualMove, type GameRecord } from '@/domain';
import { useAnalysisStore } from './analysisStore';

const actions = () => useAnalysisStore.getState().actions;
const state = () => useAnalysisStore.getState();

const twoPlyGame = (): GameRecord => {
  const one = playManualMove(createManualGame(), 0, { from: 'e2', to: 'e4' })!;
  return playManualMove(one, 1, { from: 'e7', to: 'e5' })!;
};

describe('analysis store', () => {
  beforeEach(() => {
    actions().clearGame();
  });

  it('loadGame with autoAnalyze raises a one-shot request', () => {
    actions().loadGame(twoPlyGame(), { autoAnalyze: true });
    expect(state().pendingAutoAnalysis).toBe(true);
    actions().autoAnalysisStarted();
    expect(state().pendingAutoAnalysis).toBe(false);
    actions().loadGame(twoPlyGame());
    expect(state().pendingAutoAnalysis).toBe(false);
  });

  it('keeps view preferences (orientation, view mode, camera) across games', () => {
    actions().flipBoard();
    actions().setViewMode('3d');
    actions().setCameraPreset('low-angle');
    actions().loadGame(twoPlyGame());
    expect(state()).toMatchObject({
      orientation: 'black',
      viewMode: '3d',
      cameraPreset: 'low-angle',
    });
    actions().flipBoard();
    actions().setViewMode('2d');
    actions().setCameraPreset('broadcast');
  });

  it('ignores an opening detected for a game that is no longer loaded', () => {
    const game = twoPlyGame();
    actions().loadGame(game);
    actions().openingDetected('another-game', { eco: 'A00', name: 'Stale', ply: 0 });
    expect(state().opening).toBeNull();
    actions().openingDetected(game.id, { eco: 'C20', name: "King's Pawn Game", ply: 1 });
    expect(state().opening?.eco).toBe('C20');
  });

  it('manualGameUpdated replaces the game, drops the analysis and moves the cursor to the end', () => {
    actions().loadGame(createManualGame());
    actions().analysisFailed('stale');
    actions().manualGameUpdated(twoPlyGame());
    expect(state()).toMatchObject({ cursor: 2, analysis: null, status: 'idle', error: null });
  });

  it('tracks live search depth within a position, reset when the position completes', () => {
    actions().loadGame(twoPlyGame());
    actions().analysisStarted(3);
    actions().analysisSearchProgressed(9, 16);
    expect(state().progress).toEqual({ done: 0, total: 3, depth: 9, targetDepth: 16 });
    actions().analysisProgressed(1, 3);
    expect(state().progress).toEqual({ done: 1, total: 3, depth: null, targetDepth: 16 });
  });
});
