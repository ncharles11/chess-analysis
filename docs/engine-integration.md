# Engine integration

How the app talks to Stockfish 19. The engine is a UCI program compiled to WebAssembly. It runs inside a Web Worker,
so the main thread never blocks during a search. Everything described here lives in
`src/infrastructure/engine/` and implements the `EngineAnalyzer` port in `src/application/ports/EngineAnalyzer.ts`.

## Contents

1. [Files and responsibilities](#1-files-and-responsibilities)
2. [The port contract](#2-the-port-contract)
3. [UCI parser](#3-uci-parser)
4. [StockfishWorkerEngine](#4-stockfishworkerengine)
5. [MultiPV depth selection](#5-multipv-depth-selection)
6. [Transport seam, test doubles and fixtures](#6-transport-seam-test-doubles-and-fixtures)
7. [Cross-origin isolation and deployment](#7-cross-origin-isolation-and-deployment)
8. [Known limitations](#8-known-limitations)

---

## 1. Files and responsibilities

| File | Role |
| --- | --- |
| `infrastructure/engine/uciParser.ts` | Pure parsing of `info` and `bestmove` lines. No worker, no I/O. |
| `infrastructure/engine/StockfishWorkerEngine.ts` | The adapter: boot, handshake, search queue, MultiPV collection, cancellation, disposal. Also `createWorkerTransport` and the `UciTransport` interface. |
| `public/engine/` | Engine binaries copied from the `stockfish` npm package by `scripts/copy-engine.mjs` (`postinstall`). Served as static assets. |
| `src/shared/config/env.ts` | Validates `VITE_ENGINE_FLAVOR` and `VITE_ENGINE_DEPTH`. |
| `src/di/container.ts` | Creates the adapter lazily and injects it into `analyzeGame`. The only place that names the concrete class. |

## 2. The port contract

`EngineAnalyzer` is the driven port the application depends on. The adapter must honour these rules:

- `init(): Promise<EngineInfo>` boots the engine. It is idempotent.
- `analyzePosition(fen, settings, { signal?, onProgress? })` returns a `PositionEvaluation`:
  - lines sorted by MultiPV rank, scores in side-to-move POV (raw UCI, see [algorithms §2](./algorithms.md#2-engine-output-and-score-normalization));
  - `terminal` set and no lines for game-over positions, with no search;
  - one search at a time (requests are serialised);
  - on abort: send `stop`, then reject with an `AbortError`.
- `dispose()` terminates the worker and rejects pending work.

The use case relies on these rules. `analyzeGame` also filters checkmate and stalemate itself, so the adapter's own
shortcut is a second line of defence.

## 3. UCI parser

`parseInfoLine(line)` and `parseBestMove(line)` in `uciParser.ts` are exact, line-oriented parsers.

### 3.1 `info` lines

```text
info depth 18 seldepth 24 multipv 2 score cp -35 nodes 1234 pv e7e5 g1f3 ...
  → { rank: 2, depth: 18, score: { kind: 'cp', value: -35 }, move: 'e7e5', pv: ['e7e5', 'g1f3', ...] }

info depth 9 multipv 1 score mate -3 pv ...
  → { rank: 1, depth: 9, score: { kind: 'mate', moves: -3 }, ... }
```

A line is accepted only when all of these hold:

- it starts with `info` and the second token is not `string`;
- it has a `depth` value, a `score` of kind `cp` or `mate` with an integer value, and a `pv` with at least one move;
- the score is not followed by `lowerbound` or `upperbound`. Aspiration-window fail-highs and fail-lows are not exact
  evaluations, so they are dropped.

`multipv` defaults to `1` when absent. `pv` is always the last field, so everything after it is the principal
variation.

The parser returns `null` for everything else: `info string ...`, `currmove` updates, lines with no `pv`, bounds, and
any unknown score kind.

### 3.2 `bestmove` lines

`bestmove e2e4 ponder e7e5` gives `'e2e4'`. `bestmove (none)` gives `null`. The adapter uses the bestmove line only as
the end-of-search signal. The move list comes from the `info` lines.

## 4. StockfishWorkerEngine

### 4.1 Construction

```ts
new StockfishWorkerEngine({ flavor, createTransport, crossOriginIsolated, initTimeoutMs })
// or the shorthand new StockfishWorkerEngine('lite-single')
```

| Option | Default | Meaning |
| --- | --- | --- |
| `flavor` | `'lite-single'` (`SINGLE_THREADED_FALLBACK`) | Requested engine build. |
| `createTransport` | `createWorkerTransport` | Factory that creates the UCI channel. Tests replace it. |
| `crossOriginIsolated` | `globalThis.crossOriginIsolated` | Whether multi-threaded builds may be used. |
| `initTimeoutMs` | `30000` (`DEFAULT_INIT_TIMEOUT_MS`) | Maximum time for the handshake. |

The container passes `env.engineFlavor`, which defaults to `lite-single`.

### 4.2 Flavor resolution

`engine.flavor` is the build actually loaded:

```text
if requested flavor is multi-threaded (does not end in "single")
   AND page is not cross-origin isolated
then  lite-single
else  requested flavor
```

So a multi-threaded flavor on a page without COOP/COEP silently falls back to `lite-single`. This is covered by a unit
test. The fallback is what keeps the default deployment working.

The script URL is `${BASE_URL}engine/stockfish-19${suffix}.js`, where `suffix` is `-<flavor>`, except for `full`, which
has no suffix. For example, `lite-single` gives `/engine/stockfish-19-lite-single.js`.

Only `lite-single` is copied into `public/engine/` by `scripts/copy-engine.mjs`. The other flavors need that script
extended (see [section 7](#7-cross-origin-isolation-and-deployment)).

### 4.3 Boot and handshake

`init()` stores one promise, so concurrent callers share a single boot:

1. `createTransport(url)` creates the channel. `createWorkerTransport` calls `new Worker(url)`.
2. The adapter sends `uci` and waits for a line that is exactly `uciok`. It captures `id name ...` on the way, for
   `EngineInfo.name`.
3. It sends `isready` and waits for `readyok`.
4. Both steps run inside `Promise.race` with a timer of `initTimeoutMs`. The timer rejects with
   `Stockfish did not start within <ms> ms`. A transport `error` event rejects with
   `Stockfish worker failed: <message>`.
5. On any failure the transport is terminated, `initPromise` is cleared, and the next call retries from scratch.

**Crash after boot.** Once the handshake has completed, a transport `error` event is a crash, not a boot failure.
`handleCrash()` then:

- rejects the running search with `EngineCrashedError` ("Stockfish stopped unexpectedly (<cause>). The analysis was
  interrupted; the engine restarts on the next run."), which the UI shows in its error banner;
- bumps a `generation` counter, so every search still waiting in the queue rejects with the same error instead of
  posting to the dead worker;
- terminates the transport and clears both `transport` and `initPromise`, so the next `analyzePosition` boots a fresh
  worker.

Lines or errors that arrive late from a terminated transport are ignored (each handler checks that its transport is
still the current one).

`EngineInfo` is `{ name, flavor, threads }`. `threads` is hard-coded to `1`: the adapter never sends a `Threads`
option, so the engine runs single-threaded even in a multi-threaded build.

```mermaid
stateDiagram-v2
    [*] --> NotStarted
    NotStarted --> Booting: init or first analyzePosition
    Booting --> Ready: uciok and readyok received
    Booting --> NotStarted: timeout, worker error or handshake failure, transport terminated
    Ready --> Searching: queued search starts
    Searching --> Ready: bestmove, result resolved
    Searching --> Ready: abort, stop sent, bestmove, AbortError
    Searching --> NotStarted: worker error after boot, search and queue rejected (EngineCrashedError), transport terminated
    Ready --> NotStarted: worker error after boot, transport terminated
    Ready --> Disposed: dispose
    Searching --> Disposed: dispose, running search rejected
    Disposed --> [*]
```

### 4.4 Terminal positions

`analyzePosition` first calls `terminalState(fen)`, which is `checkmate`, `stalemate` or `null`. For a terminal
position it resolves immediately with `{ fen, depth: 0, lines: [], terminal }`. It does not boot the worker or send
any command. Insufficient-material and 50-move positions are searched like any other position.

### 4.5 The search queue

`analyzePosition` chains each search onto `this.queue`. Each queued search first awaits `init()`, then runs
`search()`. The queue continues even when a search fails, because the chain is recovered with `.catch(() => undefined)`.

If the signal is already aborted when the call is made, the promise rejects with `AbortError` before anything is queued.

### 4.6 Sending a search

For each search the adapter sends exactly three commands (with `movetime` only when set):

```text
setoption name MultiPV value <min(multiPv, legalMoves)>
position fen <fen>
go depth <depth> [movetime <ms>]
```

`ucinewgame` is never sent, not even when a new game starts. This keeps the transposition table from previous
positions, which makes the next search cheaper. The side effect is that results can depend on what the engine
searched earlier (see [section 8](#8-known-limitations)).

The number of expected lines is `min(multiPv, legalMoves)`, where `legalMoves` is counted by chess.js. A
position with one legal move therefore expects one line, and `best2` is `null` downstream.

### 4.7 Cancellation

```mermaid
sequenceDiagram
    participant UI as useRunAnalysis
    participant Eng as StockfishWorkerEngine
    participant SF as Stockfish worker

    UI->>Eng: analyzePosition with signal
    Eng->>SF: go depth D
    SF-->>Eng: info lines
    UI->>Eng: AbortController.abort
    Eng->>SF: stop
    SF-->>Eng: bestmove, possibly after more info lines
    Eng-->>UI: reject DOMException AbortError
    Note over Eng: the queue moves on, the engine is idle and reusable
```

Aborting does not terminate the worker. The adapter waits for the `bestmove` reply, which guarantees that the engine
is idle before the next search starts. The `AbortError` is a `DOMException` with `name === 'AbortError'`.
`useRunAnalysis` recognises it and treats it as a normal cancel, not as a failure.

A signal that aborts while a search is still queued rejects that search when its turn comes, without sending `stop`.

### 4.8 Disposal

`dispose()` marks the adapter as disposed, fails the running search with `Engine disposed`, terminates the transport,
and makes every later `init()` reject with `Engine has been disposed`. `main.tsx` calls the container's `dispose`
on `pagehide`.

## 5. MultiPV depth selection

Each `info` line is collected in a `SearchCollector`, which tracks the depth and rank of every line.

```mermaid
flowchart TD
    Line["info line parsed: depth d, rank k, score, pv"] --> Rank{"k ≤ expected lines?"}
    Rank -- no --> Drop1[ignore]
    Rank -- yes --> Store["store line under depth d and rank k"]
    Store --> Full{"all expected ranks present at depth d?"}
    Full -- no --> Latest["remember as latest line for rank k"]
    Full -- yes --> Newer{"d ≥ depth of the current complete set?"}
    Newer -- no --> Drop2[keep the deeper complete set]
    Newer -- yes --> Complete["complete set = all ranks at depth d, sorted by rank"]
    Complete --> Progress["onProgress with the complete set, if a callback is given"]
```

Rules, as implemented:

- The **deepest complete set** wins. A set is complete when every expected MultiPV rank has reported at the same
  depth. An incomplete deeper search is ignored, so the reported depth is always a depth where all lines are
  consistent.
- When `bestmove` arrives, the result is the deepest complete set. If no depth ever completed (very short searches),
  the adapter returns the latest line per rank instead.
- If there are no lines at all, the search rejects with `Stockfish returned no scored line for <fen> (bestmove <move>)`.
- The result's `depth` is the depth of rank 1 in the returned set.

The unit test "keeps the deepest COMPLETE MultiPV set" pins this: depth 9 completes, depth 10 completes after a
`lowerbound` line is dropped, and depth 11 never completes, so the result is depth 10 and progress reports depths 9
and 10.

## 6. Transport seam, test doubles and fixtures

### 6.1 `UciTransport`

```ts
interface UciTransport {
  send(command: string): void;
  onLine(listener: (line: string) => void): void;   // single listener
  onError(listener: (error: Error) => void): void;  // single listener
  terminate(): void;
}
```

`createWorkerTransport` implements it over a Web Worker: it forwards only string messages, and turns the worker's
`error` event into an `Error`. Everything else in the adapter talks to this interface, so tests can drive the engine
without WASM or a worker.

### 6.2 Scripted transport in the adapter tests

`StockfishWorkerEngine.test.ts` defines `FakeUciTransport`. It answers `uci` with `id name Stockfish 19 Lite` and
`uciok`, answers `isready` with `readyok`, and replays `searchOutput` when it receives `go`. It can hold a search open
(`holdSearch`), so the test controls when `bestmove` arrives. It answers `stop` with a `bestmove`, can refuse the
handshake, and can crash on demand. Pass it in through `createTransport`:

```ts
const transport = new FakeUciTransport();
const engine = new StockfishWorkerEngine({
  initTimeoutMs: 200,
  createTransport: () => transport,
});
```

The covered behaviours are: a single handshake when `init` is called twice, the flavor fallback, the exact command
sequence, `movetime`, the deepest complete set, single-line positions, terminal positions that never boot the
worker, serialised searches, abort, an immediately aborted signal, boot failure and retry, and dispose.

### 6.3 `FakeEngine` for use-case tests

`tests/helpers/FakeEngine.ts` implements `EngineAnalyzer` without a transport. It answers from a scripted map of FEN to
evaluation, or from a function, and records every FEN it was asked about in `calls`. The integration tests use it to
check that `analyzeGame` searches exactly `plies + 1` positions, in order, skips terminal positions, and stops on
abort. `line(rank, move, cp, depth)` builds a `EngineLine` quickly.

### 6.4 Recorded fixture

`tests/fixtures/evaluations/opera-game.sf19-lite.d16.json` contains real Stockfish 19 output for the Opera Game:

- 34 `PositionEvaluation` entries, one for the start position and one after each of the 33 plies;
- `depth: 16` and up to two lines per position (MultiPV 2). Entry 31, the position before the forced `16...Nxb8`, has a single line because only one legal move exists;
- the final entry is the checkmate after `17.Rd8#`, with `terminal: 'checkmate'` and no lines.

The file is `{ meta, evaluations }`. `meta` records the engine (`Stockfish 19`), the npm package version, the flavor
(`lite-single`), depth, MultiPV, the game, the position count, the hash size, the recording date and the command.

The integration test `analyzeGame on recorded Stockfish evaluations` feeds `evaluations` to `FakeEngine`, checks the
metadata, and asserts that Morphy is more accurate than Black, that White has no blunder, and that `Qb8+` and `Rd8#`
are classified Best. The fixture is what turns "does the classification read like a chess player would expect?" into
a deterministic test.

**Regenerating it:** `npm run fixture:record` (see [testing.md](./testing.md#re-recording-the-evaluation-fixture)).
`scripts/record-fixture.mjs` boots the `stockfish` package in Node, sends the same UCI sequence as the adapter
(`setoption name MultiPV`, `position fen`, `go depth`), and collects results with the app's own `uciParser.ts` and
`searchCollector.ts`. Terminal positions are detected with chess.js, as in the adapter. Re-recording the Opera Game
with the default settings reproduced the previous evaluations exactly, which confirms the original file was
recorded with `lite-single`.

## 7. Cross-origin isolation and deployment

Multi-threaded Stockfish builds need `SharedArrayBuffer`, which browsers expose only on cross-origin isolated pages.
That requires two response headers:

```text
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: require-corp
```

| Environment | How the headers are set | Result |
| --- | --- | --- |
| `npm run dev` | Off by default. Set `VITE_CROSS_ORIGIN_ISOLATED=true` to add both headers in `vite.config.ts`. | Multi-threaded flavors become usable. |
| `npm run preview` | Same switch as dev, because `preview.headers` uses the same value. | Same as dev. |
| Docker (`docker/nginx.conf.template`) | The two `add_header` lines are commented out. | Only `lite-single` runs. Other flavors fall back. |
| Any static host | Configure the headers yourself. | Enable with the switch above. |

`require-corp` can block third-party images without a matching `Cross-Origin-Resource-Policy` header (for example Chess.com
avatars, noted in `vite.config.ts`). Enable it only when multi-threading is worth that cost.

To ship a multi-threaded flavor, three things must change together:

1. `scripts/copy-engine.mjs` copies that flavor's `.js` and `.wasm` into `public/engine/`. Today it copies only `lite-single`.
2. The build sets `VITE_ENGINE_FLAVOR` to that flavor (`.env` or Docker build args).
3. The HTTP layer sends the two isolation headers, using the `docker/nginx.conf.template` lines or the host's own configuration.

Also serve `.wasm` as `application/wasm`. `docker/nginx.conf.template` already does this for streaming compilation.

## 8. Known limitations

| # | Limitation | Evidence |
| --- | --- | --- |
| 1 | ~~A worker crash after boot is not recovered.~~ **Resolved in Phase 2**: see the crash paragraph in [section 4.3](#43-boot-and-handshake). | `StockfishWorkerEngine.test.ts`, "worker crash after boot". |
| 2 | ~~Partial results are not forwarded.~~ **Resolved in Phase 2**: `analyzeGame` forwards each `EngineProgress` as `onSearchProgress({ positionIndex, total, depth, targetDepth, partial })`, and the progress label shows the live depth. The eval bar still updates per completed position only. | `tests/integration/analyzeGame.test.ts`, "forwards engine search progress". |
| 3 | **Hash carries over between games.** Without `ucinewgame`, the transposition table keeps entries from earlier searches. Repeated analyses can therefore differ slightly. | Intended for speed (see [section 4.6](#46-sending-a-search)). |
| 4 | **`threads` is always reported as 1**, and the adapter never sends `Threads`. | `boot()` return value. |
| 5 | **Multi-threaded flavors are not shipped.** Only `lite-single` is copied. | `scripts/copy-engine.mjs`. |
| 6 | **The adapter never calls `stop` on its own after a timeout.** A search that never sends `bestmove` keeps its promise pending. `movetime` is the only built-in time cap. | Search code path; depth-only searches are the default. |
| 7 | **One engine for analysis and retry (Phase 3).** `di/container.ts` boots the worker once (`bootedEngine()`); retry attempts are queued on it like analysis searches, with the analysis's own depth and MultiPV. Retrying while an analysis runs therefore waits behind it. | `createEvaluateRetryAttempt`, `tests/integration/retryAndExplain.test.ts`. |

[↑ Back to top](#engine-integration)
