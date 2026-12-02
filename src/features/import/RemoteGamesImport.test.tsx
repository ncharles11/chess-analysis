import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { GameSourceError, type RemoteGameSummary } from '@/application';
import { ContainerProvider, type AppContainer } from '@/di';
import { createManualGame } from '@/domain';
import { useAnalysisStore } from '@/state';
import { RemoteGamesImport } from './RemoteGamesImport';

const summary: RemoteGameSummary = {
  id: 'abc',
  provider: 'lichess',
  white: 'Alice',
  black: 'Bob',
  whiteRating: 1850,
  blackRating: null,
  result: '1-0',
  playedAt: new Date('2026-11-30T12:00:00Z'),
  timeControl: '3+2',
  speed: 'blitz',
  url: 'https://lichess.org/abc',
  pgn: '1. e4 *',
};

function renderWith(listRecentGames: AppContainer['listRecentGames']) {
  const container = {
    listRecentGames,
    importRemoteGame: () => createManualGame(),
  } as unknown as AppContainer;
  render(
    <ContainerProvider container={container}>
      <RemoteGamesImport provider="lichess" />
    </ContainerProvider>,
  );
}

const search = (username: string) => {
  fireEvent.change(screen.getByPlaceholderText('Lichess username'), {
    target: { value: username },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Find games' }));
};

describe('<RemoteGamesImport>', () => {
  afterEach(() => {
    cleanup();
    useAnalysisStore.getState().actions.clearGame();
  });

  it('lists the games, and picking one loads it with an auto-analysis request', async () => {
    renderWith(() => Promise.resolve([summary]));
    search('alice');
    const pick = await screen.findByRole('button', { name: /Alice \(1850\) vs Bob/ });
    expect(pick.textContent).toContain('3+2 blitz');
    fireEvent.click(pick);
    expect(useAnalysisStore.getState().game).not.toBeNull();
    expect(useAnalysisStore.getState().pendingAutoAnalysis).toBe(true);
  });

  it('shows the empty state', async () => {
    renderWith(() => Promise.resolve([]));
    search('alice');
    expect(await screen.findByText(/No standard game found for alice on Lichess/)).toBeTruthy();
  });

  it('shows the adapter message for a rate limit', async () => {
    renderWith(() =>
      Promise.reject(
        new GameSourceError(
          'lichess',
          'rate-limited',
          'Lichess is rate-limiting requests. Try again in 60 s.',
          60,
        ),
      ),
    );
    search('alice');
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe(
        'Lichess is rate-limiting requests. Try again in 60 s.',
      );
    });
  });
});
