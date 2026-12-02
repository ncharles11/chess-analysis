import { DEFAULT_POSITION } from 'chess.js';
import { describe, expect, it } from 'vitest';
import type { EngineSettings } from '@/domain';
import {
  EngineCrashedError,
  StockfishWorkerEngine,
  type UciTransport,
} from './StockfishWorkerEngine';

/**
 * Scripted stand-in for the Stockfish worker: answers the handshake, and for each
 * `go` replays `searchOutput` asynchronously (unless `holdSearch` is set, in which
 * case only `stop` ends the search, like a long real search).
 */
class FakeUciTransport implements UciTransport {
  readonly sent: string[] = [];
  terminated = false;
  holdSearch = false;
  respondToHandshake = true;
  searchOutput: string[] = [
    'info depth 1 multipv 1 score cp 30 pv e2e4',
    'info depth 1 multipv 2 score cp 20 pv d2d4',
    'bestmove e2e4',
  ];
  private lineListener: (line: string) => void = () => undefined;
  private errorListener: (error: Error) => void = () => undefined;

  send(command: string): void {
    this.sent.push(command);
    const reply = (...lines: string[]) => {
      queueMicrotask(() => {
        for (const l of lines) this.lineListener(l);
      });
    };
    if (command === 'uci' && this.respondToHandshake) reply('id name Stockfish 19 Lite', 'uciok');
    else if (command === 'isready') reply('readyok');
    else if (command.startsWith('go') && !this.holdSearch) reply(...this.searchOutput);
    else if (command === 'stop')
      reply('info depth 7 multipv 1 score cp 10 pv e2e4', 'bestmove e2e4');
  }
  onLine(listener: (line: string) => void): void {
    this.lineListener = listener;
  }
  onError(listener: (error: Error) => void): void {
    this.errorListener = listener;
  }
  terminate(): void {
    this.terminated = true;
  }
  crash(message: string): void {
    this.errorListener(new Error(message));
  }
}

const settings: EngineSettings = { multiPv: 2, depth: 12, moveTimeMs: null };
const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';

function setup(options: { flavor?: 'lite-single' | 'lite'; crossOriginIsolated?: boolean } = {}) {
  const transport = new FakeUciTransport();
  const urls: string[] = [];
  const engine = new StockfishWorkerEngine({
    ...options,
    initTimeoutMs: 200,
    createTransport: (url) => {
      urls.push(url);
      return transport;
    },
  });
  return { engine, transport, urls };
}

describe('StockfishWorkerEngine', () => {
  it('performs the uci / isready handshake once and reports the engine name', async () => {
    const { engine, transport, urls } = setup();
    const [info] = await Promise.all([engine.init(), engine.init()]);
    expect(info).toEqual({ name: 'Stockfish 19 Lite', flavor: 'lite-single', threads: 1 });
    expect(transport.sent).toEqual(['uci', 'isready']);
    expect(urls).toEqual(['/engine/stockfish-19-lite-single.js']);
  });

  it('falls back to lite-single when a multi-threaded flavor runs without cross-origin isolation', async () => {
    const fallback = setup({ flavor: 'lite', crossOriginIsolated: false });
    await fallback.engine.init();
    expect(fallback.urls).toEqual(['/engine/stockfish-19-lite-single.js']);

    const isolated = setup({ flavor: 'lite', crossOriginIsolated: true });
    await isolated.engine.init();
    expect(isolated.urls).toEqual(['/engine/stockfish-19-lite.js']);
  });

  it('sends MultiPV, position and go, and resolves the ranked lines on bestmove', async () => {
    const { engine, transport } = setup();
    const result = await engine.analyzePosition(DEFAULT_POSITION, settings);
    expect(transport.sent.slice(2)).toEqual([
      'setoption name MultiPV value 2',
      `position fen ${DEFAULT_POSITION}`,
      'go depth 12',
    ]);
    expect(result).toMatchObject({ fen: DEFAULT_POSITION, depth: 1, terminal: null });
    expect(result.lines.map((l) => [l.rank, l.move, l.score])).toEqual([
      [1, 'e2e4', { kind: 'cp', value: 30 }],
      [2, 'd2d4', { kind: 'cp', value: 20 }],
    ]);
  });

  it('appends movetime when the settings cap the search time', async () => {
    const { engine, transport } = setup();
    await engine.analyzePosition(DEFAULT_POSITION, { ...settings, moveTimeMs: 500 });
    expect(transport.sent).toContain('go depth 12 movetime 500');
  });

  it('keeps the deepest COMPLETE MultiPV set and ignores bound scores', async () => {
    const { engine, transport } = setup();
    transport.searchOutput = [
      'info depth 9 multipv 1 score cp 25 pv e2e4 e7e5',
      'info depth 9 multipv 2 score cp 15 pv d2d4 d7d5',
      'info depth 10 multipv 1 score cp 40 lowerbound pv e2e4',
      'info depth 10 multipv 1 score cp 31 pv e2e4 c7c5',
      'info depth 10 multipv 2 score cp 22 pv g1f3',
      'info depth 11 multipv 1 score cp 35 pv e2e4', // depth 11 never completes
      'bestmove e2e4 ponder c7c5',
    ];
    const progress: number[] = [];
    const result = await engine.analyzePosition(DEFAULT_POSITION, settings, {
      onProgress: ({ partial }) => progress.push(partial.depth),
    });
    expect(result.depth).toBe(10);
    expect(result.lines.map((l) => [l.move, l.score])).toEqual([
      ['e2e4', { kind: 'cp', value: 31 }],
      ['g1f3', { kind: 'cp', value: 22 }],
    ]);
    expect(progress).toEqual([9, 10]);
  });

  it('expects a single line when only one legal move exists', async () => {
    const { engine, transport } = setup();
    // Black king in check from an undefended Qg7: only Kxg7 is legal.
    const fen = '7k/6Q1/8/8/8/8/8/K7 b - - 0 1';
    transport.searchOutput = ['info depth 5 multipv 1 score cp 0 pv h8g7', 'bestmove h8g7'];
    const result = await engine.analyzePosition(fen, settings);
    expect(result.terminal).toBeNull();
    expect(result.lines).toHaveLength(1);
  });

  it('returns terminal positions without searching (or even booting the worker)', async () => {
    const { engine, transport, urls } = setup();
    const foolsMate = 'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3';
    await expect(engine.analyzePosition(foolsMate, settings)).resolves.toEqual({
      fen: foolsMate,
      depth: 0,
      lines: [],
      terminal: 'checkmate',
    });
    const stalemate = '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1';
    expect((await engine.analyzePosition(stalemate, settings)).terminal).toBe('stalemate');
    expect(urls).toEqual([]);
    expect(transport.sent).toEqual([]);
  });

  it('serialises searches: the next position is sent only after the previous bestmove', async () => {
    const { engine, transport } = setup();
    transport.holdSearch = true;
    const first = engine.analyzePosition(DEFAULT_POSITION, settings);
    const second = engine.analyzePosition(AFTER_E4, settings);
    await new Promise((r) => setTimeout(r, 10));
    expect(transport.sent.filter((c) => c.startsWith('position'))).toHaveLength(1);

    transport.holdSearch = false;
    transport.send('stop'); // releases the held first search through the normal path
    await expect(first).resolves.toMatchObject({ fen: DEFAULT_POSITION });
    await expect(second).resolves.toMatchObject({ fen: AFTER_E4 });
    expect(transport.sent.filter((c) => c.startsWith('position'))).toEqual([
      `position fen ${DEFAULT_POSITION}`,
      `position fen ${AFTER_E4}`,
    ]);
  });

  it('abort sends stop, rejects with AbortError and leaves the engine usable', async () => {
    const { engine, transport } = setup();
    transport.holdSearch = true;
    const controller = new AbortController();
    const search = engine.analyzePosition(DEFAULT_POSITION, settings, {
      signal: controller.signal,
    });
    await new Promise((r) => setTimeout(r, 10));
    controller.abort();
    await expect(search).rejects.toMatchObject({ name: 'AbortError' });
    expect(transport.sent).toContain('stop');

    transport.holdSearch = false;
    await expect(engine.analyzePosition(AFTER_E4, settings)).resolves.toMatchObject({
      fen: AFTER_E4,
    });
  });

  it('rejects immediately when the signal is already aborted', async () => {
    const { engine, transport } = setup();
    await expect(
      engine.analyzePosition(DEFAULT_POSITION, settings, { signal: AbortSignal.abort() }),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(transport.sent).toEqual([]);
  });

  it('fails init on a worker error or a handshake timeout, and allows a retry', async () => {
    const { engine, transport } = setup();
    transport.respondToHandshake = false;
    const pending = engine.init();
    transport.crash('wasm failed');
    await expect(pending).rejects.toThrow('wasm failed');
    expect(transport.terminated).toBe(true);

    await expect(engine.init()).rejects.toThrow(/did not start within 200 ms/);
    transport.respondToHandshake = true;
    await expect(engine.init()).resolves.toMatchObject({ flavor: 'lite-single' });
  });

  it('dispose terminates the worker and rejects the running search', async () => {
    const { engine, transport } = setup();
    transport.holdSearch = true;
    const search = engine.analyzePosition(DEFAULT_POSITION, settings);
    await new Promise((r) => setTimeout(r, 10));
    engine.dispose();
    await expect(search).rejects.toThrow('Engine disposed');
    expect(transport.terminated).toBe(true);
    await expect(engine.init()).rejects.toThrow('disposed');
  });

  describe('worker crash after boot', () => {
    /** One fresh scripted worker per boot, like `new Worker()` after a crash. */
    function setupRestartable() {
      const transports: FakeUciTransport[] = [];
      const engine = new StockfishWorkerEngine({
        initTimeoutMs: 200,
        createTransport: () => {
          const t = new FakeUciTransport();
          t.holdSearch = transports.length === 0; // the first worker hangs mid-search
          transports.push(t);
          return t;
        },
      });
      return { engine, transports };
    }

    it('rejects the in-flight search and the queued ones with EngineCrashedError', async () => {
      const { engine, transports } = setupRestartable();
      const inFlight = engine.analyzePosition(DEFAULT_POSITION, settings);
      const queued = engine.analyzePosition(AFTER_E4, settings);
      await new Promise((r) => setTimeout(r, 10));
      expect(transports).toHaveLength(1);

      transports[0]!.crash('RuntimeError: unreachable');
      await expect(inFlight).rejects.toBeInstanceOf(EngineCrashedError);
      await expect(queued).rejects.toThrow(/stopped unexpectedly \(RuntimeError: unreachable\)/);
      expect(transports[0]!.terminated).toBe(true);
      // The queued search never reached the dead worker.
      expect(transports[0]!.sent.filter((c) => c.startsWith('position'))).toHaveLength(1);
    });

    it('re-boots a fresh worker on the next search', async () => {
      const { engine, transports } = setupRestartable();
      const inFlight = engine.analyzePosition(DEFAULT_POSITION, settings);
      await new Promise((r) => setTimeout(r, 10));
      transports[0]!.crash('worker died');
      await expect(inFlight).rejects.toBeInstanceOf(EngineCrashedError);

      await expect(engine.analyzePosition(AFTER_E4, settings)).resolves.toMatchObject({
        fen: AFTER_E4,
      });
      expect(transports).toHaveLength(2);
      expect(transports[1]!.sent.slice(0, 2)).toEqual(['uci', 'isready']);
    });

    it('recovers from a crash while idle, and ignores late output from the dead worker', async () => {
      const { engine, transports } = setupRestartable();
      await engine.init();
      const dead = transports[0]!;
      dead.crash('idle crash');
      expect(dead.terminated).toBe(true);
      dead.send('stop'); // the dead worker still emits a stray `bestmove`: must be ignored

      const result = await engine.analyzePosition(DEFAULT_POSITION, settings);
      expect(result.lines).toHaveLength(2);
      expect(transports).toHaveLength(2);
      expect(dead.sent.some((c) => c.startsWith('position'))).toBe(false);
    });
  });
});
