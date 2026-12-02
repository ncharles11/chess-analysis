import { describe, expect, it } from 'vitest';
import type { GameRecord } from '@/domain';
import type { GameSource, RemoteGameSummary } from '../ports/GameSource';
import type { PgnParser } from '../ports/PgnParser';
import {
  DEFAULT_RECENT_GAMES,
  createImportRemoteGame,
  createListRecentGames,
} from './importRemoteGames';

const recordingSource = (provider: GameSource['provider']) => {
  const calls: { username: string; max: number | undefined }[] = [];
  const source: GameSource = {
    provider,
    listRecentGames: (username, options) => {
      calls.push({ username, max: options?.max });
      return Promise.resolve([]);
    },
  };
  return { source, calls };
};

describe('listRecentGames use case', () => {
  it('trims the username, routes to the chosen provider, and defaults max', async () => {
    const lichess = recordingSource('lichess');
    const chesscom = recordingSource('chesscom');
    const list = createListRecentGames({
      sources: { lichess: lichess.source, chesscom: chesscom.source },
    });
    await list('chesscom', '  Hikaru ');
    expect(chesscom.calls).toEqual([{ username: 'Hikaru', max: DEFAULT_RECENT_GAMES }]);
    expect(lichess.calls).toEqual([]);
  });

  it.each(['', 'a', 'has space', 'semi;colon', '../etc', 'x'.repeat(31), '_leading'])(
    'rejects %j before any request (invalid-username)',
    async (username) => {
      const lichess = recordingSource('lichess');
      const list = createListRecentGames({
        sources: { lichess: lichess.source, chesscom: recordingSource('chesscom').source },
      });
      await expect(list('lichess', username)).rejects.toMatchObject({
        name: 'GameSourceError',
        code: 'invalid-username',
      });
      expect(lichess.calls).toEqual([]);
    },
  );
});

describe('importRemoteGame use case', () => {
  it('parses the summary PGN with the provider as the game source', () => {
    const seen: [string, GameRecord['source'] | undefined][] = [];
    const pgnParser: PgnParser = {
      split: (text) => [text],
      parse: (pgn, source) => {
        seen.push([pgn, source]);
        return { id: 'g' } as GameRecord;
      },
    };
    const summary = { provider: 'lichess', pgn: '1. e4 *' } as RemoteGameSummary;
    createImportRemoteGame({ pgnParser })(summary);
    expect(seen).toEqual([['1. e4 *', 'lichess']]);
  });
});
