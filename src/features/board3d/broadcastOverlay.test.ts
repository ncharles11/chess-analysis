import { describe, expect, it } from 'vitest';
import { createManualGame, playManualMove, type GameRecord } from '@/domain';
import { buildOverlayData, playerHeadline } from './broadcastOverlay';
import { clipFileName, pickRecordingFormat } from './clipRecorder';

describe('broadcast overlay data', () => {
  const base = [
    ['e2', 'e4'],
    ['e7', 'e5'],
  ].reduce<GameRecord>(
    (g, [from, to], i) => playManualMove(g, i, { from: from!, to: to! })!,
    createManualGame(),
  );
  const game: GameRecord = {
    ...base,
    white: { name: 'Carlsen', rating: 2830, title: 'GM' },
    black: { name: 'Nakamura', rating: 2790, title: null },
    headers: { ...base.headers, TimeControl: '60+0' },
    plies: base.plies.map((p, i) => ({ ...p, clockMs: [58_000, 21_000][i] ?? null })),
  };

  it('shows players, clocks, side to move and the move strip at the cursor', () => {
    const data = buildOverlayData(game, null, 2);
    expect(playerHeadline(data.white)).toBe('GM Carlsen (2830)');
    expect(playerHeadline(data.black)).toBe('Nakamura (2790)');
    expect(data.white.clock).toBe('0:58');
    expect(data.black).toMatchObject({ clock: '0:21', lowClock: true });
    expect(data.toMove).toBe('w');
    expect(data.moves.map((m) => m.label)).toEqual(['1.e4', '1…e5']);
    expect(data.current?.cursor).toBe(2);
    expect(data.whiteWin).toBeNull();
    expect(data.result).toBeNull();
  });

  it('starts from the initial position with full clocks', () => {
    const data = buildOverlayData(game, null, 0);
    expect(data.current).toBeNull();
    expect(data.white.clock).toBe('1:00');
    expect(data.toMove).toBe('w');
  });
});

describe('clip recording format', () => {
  it('prefers MP4, falls back to WebM, and reports no support', () => {
    expect(pickRecordingFormat((t) => t.startsWith('video/mp4'))).toEqual({
      mimeType: 'video/mp4;codecs=avc1',
      extension: 'mp4',
    });
    expect(pickRecordingFormat((t) => t === 'video/webm;codecs=vp8')).toEqual({
      mimeType: 'video/webm;codecs=vp8',
      extension: 'webm',
    });
    expect(pickRecordingFormat(() => false)).toBeNull();
  });

  it('names files with a sortable timestamp', () => {
    expect(clipFileName(new Date('2026-12-02T17:30:05.123Z'), 'webm')).toBe(
      'chess-clip-2026-12-02T17-30-05.webm',
    );
  });
});
