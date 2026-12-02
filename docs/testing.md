# Testing

The frontend suite is Vitest 5 with three projects, each with its own environment and include globs. It currently
has **286 tests in 42 files**, all passing. The backend (`server/`) has its own Vitest suite: **53 tests in 7 files**,
run against a real PostgreSQL (§8). This page explains how the suite is organised, which helpers
and fixtures exist, and how to add tests. The test strategy and its rationale are in
[`architecture.md`](../architecture.md) §10.

## Contents

1. [Running the tests](#1-running-the-tests)
2. [Test projects](#2-test-projects)
3. [Helpers](#3-helpers)
4. [Fixtures](#4-fixtures)
5. [How to add tests](#5-how-to-add-tests)
6. [Coverage](#6-coverage)
7. [Known gaps](#7-known-gaps)
8. [Backend tests](#8-backend-tests)

---

## 1. Running the tests

| Command | What it does |
| --- | --- |
| `npm test` | Runs all projects once (`vitest run`). |
| `npm run test:watch` | Watch mode. Reruns the tests affected by each change. |
| `npm run test:coverage` | Runs once and writes a v8 coverage report to `coverage/`. |
| `npx vitest run --project unit` | Runs one project: `unit`, `integration` or `ui`. |
| `npx vitest run src/domain/classification/pipeline.test.ts` | Runs one file. |
| `npx vitest run -t "Step 3"` | Runs tests whose name matches the pattern. |

`npm run check` runs the full gate (typecheck of the SPA and the server, lint, frontend tests, build);
`npm run check:all` adds the backend tests. See [CONTRIBUTING.md](../CONTRIBUTING.md#quality-gate).

## 2. Test projects

Defined in `vite.config.ts` under `test.projects`. Each project extends the root config, so the path alias `@` applies
everywhere.

| Project | Environment | Include globs | Files | Tests | What it covers |
| --- | --- | --- | --- | --- | --- |
| `unit` | `node` | `src/domain/**/*.test.ts`, `src/application/**/*.test.ts`, `src/infrastructure/**/*.test.ts`, `src/shared/**/*.test.ts`, `src/state/**/*.test.ts`, `src/features/**/*.test.ts` | 33 | 242 | Pure functions and classes, co-located with their source, including the pure helpers of the UI features (graph data, report card, 3D geometry, broadcast moments and overlay, clip format), the store, and the P3 adapters (backend HTTP client, Ollama NDJSON stream, settings storage). |
| `integration` | `node` | `tests/integration/**/*.test.ts` | 3 | 29 | Use cases with the real parser and the full book, a `FakeEngine` and the recorded fixture; P3: retry queue and judgement, explanation prompt, save/restore round-trip (`retryAndExplain.test.ts`). |
| `ui` | `jsdom` | `src/features/**/*.test.tsx`, `src/shared/**/*.test.tsx` | 6 | 15 | React components and hooks with `@testing-library/react`; P3: `AuthDialog`, `LlmSettingsDialog`, `RetryPanel`. |

Per-file counts, as reported by `vitest run`:

| File | Tests | Focus |
| --- | --- | --- |
| `domain/classification/pipeline.test.ts` | 30 | Rule order, every §3.3 step, D6 property, precedence. |
| `domain/accuracy/gameAccuracy.test.ts` | 18 | Volatility windows, aggregation, plausibility, per-ply Theory accuracy in both `theoryMode`s. |
| `domain/evaluation/winProbability.test.ts` | 15 | Win% symmetry, mate mapping, perspective. |
| `domain/game/manualGame.test.ts` | 11 | Manual games: FEN validation, legal and illegal moves, truncation, promotion detection. |
| `domain/classification/rules/thresholdRule.test.ts` | 11 | Inclusive threshold bounds, custom thresholds. |
| `domain/classification/sacrifice.test.ts` | 8 | Each §3.4 filter, Opera Game positions. |
| `domain/chess/see.test.ts` | 8 | SEE, king rule, x-ray attackers, attacked pieces. |
| `domain/accuracy/moveAccuracy.test.ts` | 8 | Bounds and monotonicity of the per-move formula. |
| `domain/config/analysisConfig.test.ts` | 8 | §3.7 defaults, deep freeze, merge and validation. |
| `domain/chess/pieceTracking.test.ts` | 6 | Stable piece identities for 3D animation: captures, en passant, castling, promotion. |
| `domain/analysis/buildClassificationInputs.test.ts` | 5 | Mapping of N + 1 evaluations to ply inputs. |
| `domain/chess/material.test.ts` | 2 | Material totals and advantage. |
| `application/use-cases/importRemoteGames.test.ts` | 9 | Username validation before any request, provider routing, PGN import. |
| `infrastructure/llm/OllamaExplanationProvider.test.ts` | 11 | Request shape, NDJSON lines split across chunks, `/ollama` relative URL, unreachable (+ `OLLAMA_ORIGINS` hint), proxy 502, missing model, in-stream error, connection lost, abort before/during the stream, invalid URLs, `/api/tags` parsing. |
| `infrastructure/backend/backendAdapters.test.ts` | 5 | Same-origin JSON requests, `/me` 401 → null, error-code mapping, static-hosting answers → `unavailable`, pagination query, date conversion, CRUD paths. |
| `features/board3d/broadcastMoments.test.ts` | 7 | Captures, checkmate vs resignation topple, checked king, moment ranking, `%clk` clocks, clock format, shot framing. |
| `features/board3d/broadcastOverlay.test.ts` | 4 | HUD model (players, clocks, side to move, move strip), MP4/WebM selection, clip file name. |

Retry, explanation and save/restore are covered end to end on the Opera Game in
`tests/integration/retryAndExplain.test.ts` (10 tests), with the recorded evaluations and a scripted engine for the
attempts.
| `application/use-cases/detectOpening.test.ts` | 4 | Last named book position, stop at the first out-of-book ply. |
| `infrastructure/engine/StockfishWorkerEngine.test.ts` | 15 | Handshake, flavors, MultiPV, progress, abort, timeout, dispose, crash after boot and re-boot. |
| `infrastructure/engine/uciParser.test.ts` | 7 | `info` and `bestmove` parsing rules. |
| `infrastructure/game-sources/LichessGameSource.test.ts` | 9 | NDJSON parsing, request shape (no credentials or identifying headers), 404, 429, network, variants. |
| `infrastructure/game-sources/ChessComGameSource.test.ts` | 7 | Archive scan, URL guard, rules filter, errors. |
| `infrastructure/pgn/ChessJsPgnParser.test.ts` | 4 | Opera Game, `[%clk]`, multi-game split, illegal moves. |
| `infrastructure/opening/StaticOpeningBook.test.ts` | 3 | EPD lookup, ECO names, unknown positions. |
| `shared/lib/formatEval.test.ts` | 6 | Eval labels from White's point of view. |
| `shared/theme/classificationStyles.test.ts` | 1 | Palette matches §2.2 and the Tailwind tokens. |
| `state/analysisStore.test.ts` | 5 | Kept preferences, auto-analysis flag, opening guard, manual updates. |
| `features/board3d/boardGeometry.test.ts` | 4 | Square ↔ world mapping and camera presets mirrored for Black. |
| `features/eval-graph/evalGraphData.test.ts` | 2 | Graph points and cursor mapping. |
| `features/report-export/reportCard.test.ts` | 2 | Report card model and file name. |
| `features/import/RemoteGamesImport.test.tsx` (ui) | 3 | List, pick → auto-analysis, error and empty states. |
| `features/analysis-page/useKeyboardNavigation.test.tsx` (ui) | 3 | Arrows, Home / End, F, ignored keys in fields and with modifiers. |
| `features/summary/SummaryTable.test.tsx` (ui) | 1 | Accuracies + 9 rows. |
| `tests/integration/analyzeGame.test.ts` | 15 | N + 1 searches, Theory modes, progress forwarding, recorded fixture and its metadata. |
| `tests/integration/detectOpening.test.ts` | 4 | Opera Game (C41), Najdorf Adams Attack (B90), transposition, custom FEN. |

Testing Library does not clean up automatically because Vitest globals are off: call `cleanup()` in `afterEach`.

## 3. Helpers

Shared helpers live in `tests/helpers/`. Import them with the `@tests` alias, for example
`import { FakeEngine } from '@tests/helpers/FakeEngine';`.

### 3.1 `tests/helpers/factories.ts`

| Export | Purpose |
| --- | --- |
| `cp(value)` | `NormalizedEval` for a centipawn score from the player's point of view. |
| `mate(moves)` | `NormalizedEval` for a mate. `n > 0` means the player mates, `n < 0` means the player is mated. |
| `score.cp(value)`, `score.mate(moves)` | Raw `EngineScore` values. |
| `makeInput(overrides?)` | A `ClassificationInput` for a quiet, non-book move that matches the engine's best move in an equal position. Override only what the test is about. |
| `makeConfig(classificationOverrides?)` | An `AnalysisConfig` with the default values and the given classification overrides. |

Example:

```ts
const input = makeInput({ best1: { move: 'e2e4', eval: cp(150) }, evalAfter: cp(-20) });
const config = makeConfig({ winLossOkay: 4 });
```

### 3.2 `tests/helpers/FakeEngine.ts`

- `FakeEngine` implements `EngineAnalyzer`. Build it with a `Map<Fen, PositionEvaluation>` or a function `(fen) => PositionEvaluation`.
  It records every requested FEN in `calls` and `disposed`. A FEN missing from the script rejects with an error,
  which is useful to detect unexpected searches.
- `line(rank, move, cp, depth = 16)` builds one `EngineLine` with a centipawn score.

- It streams `onProgress` twice per search (half depth, then full depth), so progress forwarding can be asserted.

### 3.3 `tests/helpers/fixtures.ts`

- `readFixture('games/opera-game.pgn')` reads a file under `tests/fixtures/` as UTF-8 text.
- `readEvaluationFixture(path)` reads a recorded evaluation file, validates its shape and returns
  `{ meta, evaluations }` (`EvaluationFixtureMeta`: engine, package, flavor, depth, MultiPV, game, positions, hash,
  recording date and command).

### 3.3b `tests/helpers/scriptedFetch.ts`

`scriptedFetch(routes)` returns a `fetch` double that answers by URL prefix and records every request (URL and
`RequestInit`), and `json(body, init?)` builds a JSON `Response`. The game-source tests use it to assert both the
parsing and the request shape: `credentials: 'omit'`, `referrerPolicy: 'no-referrer'`, only an `Accept` header.

### 3.4 Test doubles inside the engine tests

`src/infrastructure/engine/StockfishWorkerEngine.test.ts` defines its own `FakeUciTransport`, which replays UCI output
through the `UciTransport` seam (see [engine-integration.md §6](./engine-integration.md#6-transport-seam-test-doubles-and-fixtures)).
It is local to that file because nothing else needs it.

## 4. Fixtures

| Path | Content | Used by |
| --- | --- | --- |
| `tests/fixtures/games/opera-game.pgn` | Paul Morphy vs Duke Karl / Count Isouard, Paris 1858. 33 plies, `1-0`, mate on move 17. | `ChessJsPgnParser` tests, sacrifice tests (positions copied into the test), integration tests. |
| `tests/fixtures/evaluations/opera-game.sf19-lite.d16.json` | `{ meta, evaluations }`: 34 `PositionEvaluation` entries from Stockfish 19 `lite-single`, depth 16, MultiPV 2. `meta` records the engine, npm package version, flavor, depth, MultiPV, game, hash and recording command. | Integration test "analyzeGame on recorded Stockfish evaluations" (which also checks the metadata). |

### Re-recording the evaluation fixture

```bash
npm run fixture:record                       # Opera Game, lite-single, depth 16, MultiPV 2
node scripts/record-fixture.mjs --pgn tests/fixtures/games/x.pgn --out tests/fixtures/evaluations/x.json --depth 18
```

`scripts/record-fixture.mjs` runs the `stockfish` npm package in Node (about 26 s for the Opera Game) and reuses the
app's own `uciParser.ts` and `searchCollector.ts` through Node 24 type stripping, so the fixture is collected exactly
as the browser adapter would collect it. Re-recording with the same settings reproduced the previous evaluations
byte for byte. Re-record only when the engine version or the settings change, and rerun the integration tests.

## 5. How to add tests

Place tests next to the code they test (`foo.ts` → `foo.test.ts`), except for cross-cutting use-case tests, which go
in `tests/integration/`. Name `describe` blocks after the spec step they cover (`Step 3 — Brilliant`), and use
`it` titles that state the expected result (`... → brilliant`). This matches the existing files and makes the
spec-to-test mapping easy to read.

### 5.1 Domain rule or threshold

1. Build the input with `makeInput()`, and use `cp()` and `mate()` for the evaluations.
2. Call `classifyMove(input, config)` or the rule directly, for example `brilliantRule.apply(ctx)`.
3. Assert the classification, the reason and, where relevant, `decidedBy`.
4. Add the test to the matching `describe('Step N — ...')` block in `pipeline.test.ts`. Use the precedence block for
   interactions between steps.

The rule is required to have one test for each branch (architecture rule 1). Do not use a real engine in unit tests.

### 5.2 SEE or sacrifice

Use FEN positions and play the move with chess.js in the test (see `playLine` in `sacrifice.test.ts`). Reference
positions from the Opera Game are copied into the test with their move, so the test stays self-contained.

### 5.3 Accuracy

Test pure functions with explicit arrays of `AccuracyPly` and a Win% curve. Add a property check (monotonic, bounded,
symmetric) when the invariant is general.

### 5.4 Engine adapter

Inject a scripted transport through `createTransport`, as `FakeUciTransport` does. Use a short `initTimeoutMs` (200 ms
in the existing tests) so timeouts fail fast. Never depend on the real `public/engine/` files in a unit test.

### 5.5 Use case

Use `FakeEngine` with a scripted evaluation, and the real `ChessJsPgnParser` and `StaticOpeningBook`. Assert engine
calls (`engine.calls`) as well as the output, because the N + 1 search contract is part of the behaviour.

### 5.6 React component

Add a `*.test.tsx` under `src/features/<feature>/` (jsdom project). Render with `@testing-library/react`, pass props or
prepare the Zustand store, and query by role or text. Use `useContainer` only through a `ContainerProvider` with a fake
container, never by importing an adapter. `SummaryTable.test.tsx` is the reference example.

### 5.7 Lint and types

- Test files may use non-null assertions (`eslint.config.js` turns `no-non-null-assertion` off for `*.test.ts(x)` and `tests/**`).
- `tsconfig.test.json` type-checks tests, helpers and fixtures. It runs as part of `npm run typecheck`.

## 6. Coverage

`npm run test:coverage` (v8 provider) measures `src/domain/**` and `src/application/**`, excluding test files and
`index.ts` barrels. The last measurement (end of Phase 3, 286 tests, 2026-12-02):

| Scope | Statements | Branches | Functions | Lines |
| --- | --- | --- | --- | --- |
| All measured files | 94.83% | 86.34% | 95.71% | 96.15% |
| `domain/classification` | 99.03% | 98.95% | 100% | 98.84% |
| `domain/accuracy` | 100% | 94.44% | 100% | 100% |
| `domain/chess` | 95.83% | 86.76% | 94.44% | 98.08% |
| `domain/evaluation` | 95.83% | 93.75% | 100% | 100% |
| `domain/analysis` | 93.94% | 85.00% | 100% | 93.33% |
| `domain/game` | 95.45% | 84.21% | 100% | 94.92% |
| `domain/retry` | 100% | 75.00% | 100% | 100% |
| `domain/config` | 86.11% | 84.44% | 100% | 90.32% |
| `domain/common` | 90.91% | 53.85% | 92.86% | 96.43% |
| `application/ports` | 100% | 100% | 100% | 100% |
| `application/use-cases` | 90.91% | 76.67% | 89.47% | 92.50% |

Adapters (`infrastructure/`) and features are not part of the measured scope; their tests are listed in §2.

The architecture sets a target of at least 90% on `domain/`. The domain modules as a whole are above that on
statements, lines and functions. One module falls short on statements: `domain/config` (86%). Branch coverage is lower in
`domain/common` (`math.ts`, 54%), `application/use-cases` (77%: mostly the defensive branches of
`restoreSavedGame`) and `domain/retry` (75%). There is no enforced
coverage threshold in the Vitest config.

## 7. Known gaps

- **No end-to-end test.** Playwright is still planned. The real Stockfish worker, cancellation, the Lichess import,
  the 3D view, the PNG export and the mobile layout were checked manually in Chrome during Phase 2. Phase 3 was
  checked manually in Chrome against the docker compose stack: sign-up, session after reload, save, history, open,
  retry from the history (rejected, revealed and accepted attempts), 3D broadcast (checkmate shot, topple, HUD),
  showcase fullscreen with autoplay, clip export (MP4 decoded and inspected), and LLM settings + streaming against a
  **mock** Ollama (no real model was available).
- **`ui` tests cover only part of the UI.** `SummaryTable`, `RemoteGamesImport` and the keyboard hook have tests; the
  boards, eval bar, move list, eval graph rendering and import tabs do not. Pure UI helpers (graph data, report card
  model, 3D geometry) are unit-tested instead.
- **3D scene, recorder and fullscreen hooks** have no automated tests (WebGL and `MediaRecorder` are not available in
  jsdom); their pure parts (moments, overlay model, format choice) are unit-tested.
- **No coverage gate.** The thresholds in the architecture are not enforced by the tooling, and the repository
  contains no CI configuration that runs the suite.


## 8. Backend tests

`npm run server:test` (or `npm --prefix server test`) runs the backend suite. It needs a PostgreSQL, found in this
order by `server/test/globalSetup.ts`:

1. `TEST_DATABASE_URL` if set (any disposable database: tables are truncated);
2. otherwise a throwaway `postgres:17-alpine` Docker container on a random port with its data in tmpfs, removed
   afterwards;
3. otherwise a temporary cluster created with the local `initdb` / `pg_ctl` binaries.

Migrations run once per run; every test starts from empty tables. Files run sequentially (`fileParallelism: false`).
The HTTP suites build the real app (`buildApp` + real repositories + argon2 with a lowered memory cost for speed) and
drive it with `app.inject()`.

| File | Tests | Focus |
| --- | --- | --- |
| `test/auth.test.ts` | 7 | Sign-up (cookie attributes, argon2id hash stored), duplicate e-mail, login / `/me` / logout with server-side revocation, identical 401s, new token per login, forged cookies, TTL expiry and sliding renewal. |
| `test/games.test.ts` | 10 | Save, fetch with JSON round-trip, keyset pagination + total, bad pagination input, delete, isolation between users, auth on every route, non-uuid ids, 8 MiB body limit, quota. |
| `test/security.test.ts` | 9 | CSRF by `Origin` and by `Sec-Fetch-Site`, `text/plain` refused, auth rate limit, CORS allowlist, security headers + `no-store`, cookie name without `Secure`, health + JSON 404, generic 500. |
| `src/**.test.ts` (4 files) | 27 | Env parsing (names only in errors), the CSRF predicate, the history cursor codec and service rules, the password hasher. |

[↑ Back to top](#testing)
