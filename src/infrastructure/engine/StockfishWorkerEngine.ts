import { Chess } from 'chess.js';
import type { EngineAnalyzer, EngineInfo, EngineProgress } from '@/application';
import { terminalState, type EngineSettings, type Fen, type PositionEvaluation } from '@/domain';
import type { StockfishFlavor } from '@/shared/config/env';
import { SearchCollector } from './searchCollector';
import { parseBestMove, parseInfoLine } from './uciParser';

export type { StockfishFlavor };

/** Served from public/engine/ (copied by scripts/copy-engine.mjs). */
export const engineUrl = (flavor: StockfishFlavor): string =>
  `${import.meta.env.BASE_URL}engine/stockfish-19${flavor === 'full' ? '' : `-${flavor}`}.js`;

export const isMultiThreaded = (flavor: StockfishFlavor): boolean => !flavor.endsWith('single');

/** Fallback when a multi-threaded flavor is requested on a non-isolated page. */
export const SINGLE_THREADED_FALLBACK: StockfishFlavor = 'lite-single';

/** The WASM download + NNUE load must finish within this delay (fail loudly, not hang). */
export const DEFAULT_INIT_TIMEOUT_MS = 30_000;

/**
 * Minimal line-oriented channel to a UCI engine. The default implementation wraps
 * a Web Worker; tests inject a scripted fake (no worker, no WASM).
 */
export interface UciTransport {
  send(command: string): void;
  /** Registers the single listener for engine output lines. */
  onLine(listener: (line: string) => void): void;
  /** Registers the single listener for fatal transport errors (script / WASM load failure). */
  onError(listener: (error: Error) => void): void;
  terminate(): void;
}

export type UciTransportFactory = (url: string) => UciTransport;

/** Stockfish's worker posts plain strings; anything else is ignored. */
export const createWorkerTransport: UciTransportFactory = (url) => {
  const worker = new Worker(url);
  let lineListener: (line: string) => void = () => undefined;
  let errorListener: (error: Error) => void = () => undefined;
  worker.addEventListener('message', (event: MessageEvent<unknown>) => {
    if (typeof event.data === 'string') lineListener(event.data);
  });
  worker.addEventListener('error', (event: ErrorEvent) => {
    errorListener(
      new Error(`Stockfish worker failed: ${event.message || 'could not load engine'}`),
    );
  });
  return {
    send: (command) => {
      worker.postMessage(command);
    },
    onLine: (listener) => {
      lineListener = listener;
    },
    onError: (listener) => {
      errorListener = listener;
    },
    terminate: () => {
      worker.terminate();
    },
  };
};

export interface StockfishWorkerEngineOptions {
  readonly flavor?: StockfishFlavor;
  readonly createTransport?: UciTransportFactory;
  /** Defaults to globalThis.crossOriginIsolated; multi-threaded flavors need it. */
  readonly crossOriginIsolated?: boolean;
  readonly initTimeoutMs?: number;
}

type SearchOptions = { signal?: AbortSignal; onProgress?: (p: EngineProgress) => void };

interface ActiveSearch {
  readonly onLine: (line: string) => void;
  readonly fail: (error: Error) => void;
}

const abortError = (): DOMException => new DOMException('Engine search aborted', 'AbortError');

/**
 * The worker died AFTER a successful boot (WASM abort, out of memory, uncaught error).
 * The running search and every search queued at that moment reject with this error;
 * the adapter then resets itself so the NEXT search boots a fresh worker.
 */
export class EngineCrashedError extends Error {
  constructor(cause: string) {
    super(
      `Stockfish stopped unexpectedly (${cause}). The analysis was interrupted; ` +
        'the engine restarts on the next run.',
    );
    this.name = 'EngineCrashedError';
  }
}

/**
 * Stockfish WASM adapter. The engine script IS the Web Worker (it speaks UCI
 * over postMessage), so the main thread never blocks on search.
 *
 *  init():   creates the worker; 'uci' → 'uciok'; 'isready' → 'readyok'. Multi-threaded
 *            flavors are used only when the page is cross-origin isolated, otherwise
 *            it falls back to lite-single. Idempotent.
 *  analyzePosition(fen):
 *            - terminal positions (checkmate / stalemate) → { lines: [], terminal } WITHOUT searching.
 *            - 'ucinewgame' is NOT sent between plies of one game (keeps the hash useful).
 *            - 'setoption name MultiPV value N' ; 'position fen <fen>' ; 'go depth D [movetime T]'
 *            - keeps the deepest complete MultiPV set, streams onProgress, resolves on 'bestmove'.
 *            - queue: one search at a time (a Promise chain).
 *            - abort: posts 'stop', waits for 'bestmove' (the engine must be idle before
 *              the next search), then rejects with DOMException('AbortError').
 *  crash:    a worker error after boot rejects the running search AND the searches queued
 *            at that moment with EngineCrashedError, terminates the transport and clears
 *            initPromise, so the next search re-boots (see `handleCrash`).
 *  dispose(): terminates the worker and rejects pending work.
 */
export class StockfishWorkerEngine implements EngineAnalyzer {
  private readonly requestedFlavor: StockfishFlavor;
  private readonly createTransport: UciTransportFactory;
  private readonly isolated: boolean;
  private readonly initTimeoutMs: number;

  private transport: UciTransport | null = null;
  private initPromise: Promise<EngineInfo> | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private active: ActiveSearch | null = null;
  private disposed = false;
  /** Bumped on every crash: searches queued under an older generation are rejected. */
  private generation = 0;
  private lastCrash: EngineCrashedError | null = null;

  constructor(options: StockfishWorkerEngineOptions | StockfishFlavor = {}) {
    const opts = typeof options === 'string' ? { flavor: options } : options;
    this.requestedFlavor = opts.flavor ?? SINGLE_THREADED_FALLBACK;
    this.createTransport = opts.createTransport ?? createWorkerTransport;
    this.isolated =
      opts.crossOriginIsolated ??
      (typeof globalThis.crossOriginIsolated === 'boolean' && globalThis.crossOriginIsolated);
    this.initTimeoutMs = opts.initTimeoutMs ?? DEFAULT_INIT_TIMEOUT_MS;
  }

  /** Flavor actually loaded (after the cross-origin-isolation fallback). */
  get flavor(): StockfishFlavor {
    return isMultiThreaded(this.requestedFlavor) && !this.isolated
      ? SINGLE_THREADED_FALLBACK
      : this.requestedFlavor;
  }

  init(): Promise<EngineInfo> {
    if (this.disposed) return Promise.reject(new Error('Engine has been disposed'));
    this.initPromise ??= this.boot().catch((error: unknown) => {
      this.transport?.terminate();
      this.transport = null;
      this.initPromise = null; // allow a retry
      throw error;
    });
    return this.initPromise;
  }

  analyzePosition(
    fen: Fen,
    settings: EngineSettings,
    options: SearchOptions = {},
  ): Promise<PositionEvaluation> {
    const terminal = terminalState(fen);
    if (terminal !== null) return Promise.resolve({ fen, depth: 0, lines: [], terminal });
    if (options.signal?.aborted) return Promise.reject(abortError());

    const generation = this.generation;
    const run = this.queue.then(async () => {
      // A crash happened while this search was waiting in the queue: fail it rather
      // than silently re-running it on a new worker the caller never asked for.
      if (generation !== this.generation) {
        throw this.lastCrash ?? new EngineCrashedError('worker error');
      }
      await this.init();
      return this.search(fen, settings, options);
    });
    // Keep the chain alive whatever the outcome of this search.
    this.queue = run.catch(() => undefined);
    return run;
  }

  dispose(): void {
    this.disposed = true;
    this.active?.fail(new Error('Engine disposed'));
    this.active = null;
    this.transport?.terminate();
    this.transport = null;
  }

  private async boot(): Promise<EngineInfo> {
    const transport = this.createTransport(engineUrl(this.flavor));
    this.transport = transport;

    let engineName = 'Stockfish';
    let pending: { expect: string; resolve: () => void } | null = null;
    let failBoot: (error: Error) => void = () => undefined;

    let booted = false;

    transport.onLine((line) => {
      if (this.transport !== transport) return; // a stale worker after a crash
      if (this.active) {
        this.active.onLine(line);
        return;
      }
      if (line.startsWith('id name ')) engineName = line.slice('id name '.length);
      if (pending && line.trim() === pending.expect) {
        const { resolve } = pending;
        pending = null;
        resolve();
      }
    });
    transport.onError((error) => {
      if (this.transport !== transport) return;
      if (booted) this.handleCrash(error);
      else failBoot(error);
    });

    const handshake = (command: string, expect: string) =>
      new Promise<void>((resolve) => {
        pending = { expect, resolve };
        transport.send(command);
      });

    let timer: ReturnType<typeof setTimeout> | undefined;
    const failure = new Promise<never>((_, reject) => {
      failBoot = reject;
      timer = setTimeout(() => {
        reject(new Error(`Stockfish did not start within ${this.initTimeoutMs} ms`));
      }, this.initTimeoutMs);
    });

    try {
      await Promise.race([
        (async () => {
          await handshake('uci', 'uciok');
          await handshake('isready', 'readyok');
        })(),
        failure,
      ]);
    } finally {
      clearTimeout(timer);
    }
    booted = true;
    return { name: engineName, flavor: this.flavor, threads: 1 };
  }

  /** Post-boot worker failure: fail in-flight and queued work, then reset for a fresh boot. */
  private handleCrash(error: Error): void {
    const crash = new EngineCrashedError(error.message);
    this.lastCrash = crash;
    this.generation += 1;
    const active = this.active;
    this.active = null;
    active?.fail(crash);
    this.transport?.terminate();
    this.transport = null;
    this.initPromise = null;
  }

  private search(
    fen: Fen,
    settings: EngineSettings,
    { signal, onProgress }: SearchOptions,
  ): Promise<PositionEvaluation> {
    const transport = this.transport;
    if (!transport || this.disposed) return Promise.reject(new Error('Engine is not running'));
    if (signal?.aborted) return Promise.reject(abortError());

    const legalMoves = new Chess(fen).moves().length;
    const collector = new SearchCollector(Math.min(settings.multiPv, legalMoves));

    return new Promise<PositionEvaluation>((resolve, reject) => {
      let aborted = false;
      const onAbort = () => {
        aborted = true;
        transport.send('stop'); // the engine still answers with 'bestmove'
      };
      const finish = () => {
        this.active = null;
        signal?.removeEventListener('abort', onAbort);
      };

      this.active = {
        onLine: (line) => {
          const info = parseInfoLine(line);
          if (info) {
            const complete = collector.add(info);
            if (complete && onProgress) {
              onProgress({
                fen,
                partial: { fen, depth: info.depth, lines: complete, terminal: null },
              });
            }
            return;
          }
          if (!line.startsWith('bestmove')) return;
          finish();
          if (aborted) {
            reject(abortError());
            return;
          }
          const lines = collector.result();
          const best = lines[0];
          if (!best) {
            const move = parseBestMove(line) ?? 'none';
            reject(new Error(`Stockfish returned no scored line for ${fen} (bestmove ${move})`));
            return;
          }
          resolve({ fen, depth: best.depth, lines, terminal: null });
        },
        fail: (error) => {
          finish();
          reject(error);
        },
      };
      signal?.addEventListener('abort', onAbort, { once: true });

      transport.send(`setoption name MultiPV value ${settings.multiPv}`);
      transport.send(`position fen ${fen}`);
      transport.send(
        settings.moveTimeMs === null
          ? `go depth ${settings.depth}`
          : `go depth ${settings.depth} movetime ${settings.moveTimeMs}`,
      );
    });
  }
}
