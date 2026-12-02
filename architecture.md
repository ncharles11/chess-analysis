# Architecture — Chess Game Analyzer

> Reference document for implementation. Functional source: [`requirements.md`](./requirements.md).
> `§x.y` references point to sections of the specification. Decisions `Dn` and open points `On` are
> listed in §12. This document describes the **scaffold that actually exists in the repository**
> (validated by `npm run check`: typecheck → lint → tests → build).

---

## 0. Architecture Decision Record (summary)

**Decision:** a **100% client-side** web application (SPA) in **strict TypeScript**, built with **Vite 8 + React 19**,
organised as **Clean Architecture / Ports & Adapters** with a feature-sliced presentation layer.
Stockfish 19 runs as **WASM inside a Web Worker** in the browser. Phases 1 and 2 need no server infrastructure.

**Phase 3 amendment:** an **optional** backend (`server/`: Fastify + PostgreSQL, §15) adds accounts and a saved-analysis
history. The analysis itself still runs entirely in the browser, and the SPA keeps working **anonymously and without
any backend** (static hosting): account features hide themselves when `/api` does not answer. LLM explanations use a
**local** model through Ollama (§16), called from the browser; no AI provider key exists anywhere in the system.

**Why:**

1. **The core value is a pure, deterministic computation**: evaluation normalisation, Win%, the ordered 6-step
   classification pipeline, SEE and volatility-weighted accuracy. It must be unit-testable without a browser,
   a worker or React. Hence an isolated `domain/` layer whose purity is **enforced by ESLint** and proven with
   deliberate violations (§4).
2. **The engine is the expensive resource.** Running it on the user's machine means zero server cost and full
   privacy, and the app deploys as a static site. The `EngineAnalyzer` port lets the adapter be swapped (server
   engine, cloud eval) without touching the domain.
3. **No SSR is needed.** The page is an interactive tool with no SEO content, so Next.js would only add
   complexity: a client/server boundary and harder COOP/COEP headers. Vite gives an instant dev server and simple
   code-splitting to isolate three.js.
4. **The 2D and 3D views are two projections of the same state.** A single global store (`cursor`, `analysis`)
   makes the 2D ↔ 3D toggle lossless, as required by §2.5.

---

## 1. Structuring requirements

| Requirement | Source | Architectural consequence |
| --- | --- | --- |
| MultiPV ≥ 2 for every position | §3.1, §3.7 | `EngineSettings.multiPv` validated ≥ 2 when the config is built |
| **Strictly ordered** pipeline, first matching rule wins | §3.3 | Pipeline typed `[...PartialRule[], TotalRule]`: the last rule always decides (compiler-checked); the order is locked by a test |
| Eval normalised to the player's perspective | §3.2 | `NormalizedEval` type distinct from `EngineScore` (raw UCI); one conversion function, `normalizeScore()` |
| Configurable constants | §3.7 | Immutable `AnalysisConfig`, **passed explicitly** to every rule (never imported as a global inside a rule) |
| Lossless 2D/3D toggle | §2.5 | `cursor` shared in the store; the 3D board is a `React.lazy` chunk |
| Strictly consistent colours everywhere | §2.2, §4 | One exhaustively-typed `CLASSIFICATION_STYLES` table; a test checks it stays in sync with the CSS tokens |
| Dark Liquid Glass theme | §4 | Tailwind utilities `glass` / `glass-hud`, with a `prefers-reduced-transparency` fallback |
| 3-phase roadmap | §5 | Phase 2 ports already defined (`GameSource`, `OpeningBook.lookup`); stubs explicitly marked |

---

## 2. Technology stack

Versions checked on npm on 2026-12-02 and locked in `package-lock.json`.

| Area | Choice | Version | Rationale | Rejected alternatives |
| --- | --- | --- | --- | --- |
| Language | TypeScript (strict, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `erasableSyntaxOnly`) | `~6.0.3` | `typescript-eslint@8` caps TS at `<6.1`; TS 7 (native) is not yet supported by typed linting | TS 7: adopt once typescript-eslint supports it |
| Bundler / dev | Vite (Rolldown) | `^8.4.1` | Instant startup, ES workers, `React.lazy` → separate 3D chunk | Next.js 16: SSR unnecessary, client/server boundary superfluous |
| UI | React + React DOM | `~19.3.1` | Ecosystem (r3f, react-chessboard); `@react-three/fiber@9` caps React at `<19.4` | — |
| Chess rules | chess.js | `^1.4.0` | FEN/PGN/SAN/LAN, `attackers()` / `isAttacked()` for the SEE; pure, so allowed in the domain | — |
| Engine | stockfish (nmrugg, Stockfish 19 WASM) | `^19.0.1` | `lite-single` flavor: ≈1.7 MB, **no COOP/COEP headers needed**, works on any static host | Server-side engine (cost, latency); `full` flavor (≈94 MB) |
| 2D board | react-chessboard | `^5.12.4` | MIT, `options` API, arrows, `squareRenderer` for badges | chessground (**GPL-3**, rejected for UI code) |
| 3D | three + @react-three/fiber + @react-three/drei | `^0.187` / `^9.8.2` / `^10.7.9` | Declarative scene, OrbitControls, sprite badges anchored in the scene | Babylon.js (less idiomatic in React) |
| Global state | Zustand | `^5.1.0` | Minimal store with fine-grained selectors (the board does not re-render on analysis progress) | Redux Toolkit (verbose), Context alone (re-renders) |
| Eval graph | Recharts (lazy chunk) | `^3.11.3` | Simple clickable curve | visx (lower level) |
| Styles | Tailwind CSS 4 (`@tailwindcss/vite`) | `^4.3.5` | `@theme` tokens, `@utility` for Liquid Glass | CSS-in-JS |
| Tests | Vitest (projects: `unit`, `integration`, `ui`) + Testing Library + jsdom | `^5.1.2` | Same transform pipeline as Vite | Jest |
| Lint / format | ESLint 10 flat + typescript-eslint `strictTypeChecked` + react-hooks 7 + Prettier | — | Layer boundaries are `no-restricted-imports` rules | — |
| Container | Node 24 alpine build → `nginx-unprivileged` (non-root, port 8080) | — | Static SPA, `application/wasm` MIME, healthcheck | — |
| 3D post-processing (P3) | @react-three/postprocessing + postprocessing | `^3.2.2` / `^6.39.6` | Bloom, depth of field, vignette as R3F components; loaded as its own lazy chunk | Hand-written EffectComposer passes |
| Backend HTTP (P3) | Fastify + @fastify/{cookie,cors,helmet,rate-limit} | `^5` | Fast, schema-friendly, `inject()` for in-process tests, first-party security plugins | Express (no built-in typing/injection), NestJS (heavy for 8 routes) |
| Backend DB (P3) | PostgreSQL 17 + Kysely + pg | `^0.29` / `^8` | Typed SQL query builder with a built-in migrator, no codegen step, no ORM runtime | Prisma (engine binary, codegen), Drizzle (fine too; Kysely chosen for its explicit SQL) |
| Validation (P3) | zod | `^4` | One schema per route body / query; errors mapped to a stable 400 envelope | Hand-written guards |
| Password hashing (P3) | @node-rs/argon2 (argon2id) | `^2` | OWASP-recommended KDF, prebuilt binaries (no node-gyp in Docker) | bcrypt (72-byte limit), scrypt |
| Local LLM (P3) | Ollama (`/api/chat` NDJSON stream, `/api/tags`) | any | Runs on the user's machine; no key, no third-party data flow | Hosted LLM APIs (key management, privacy) |

> **Node ≥ 24.15** (`engines`, `.nvmrc`). `jsdom@31` declares `^24.15.0`; Node 24.13 still runs everything with an
> `EBADENGINE` warning. `scripts/record-fixture.mjs` relies on Node 24 type stripping to import `uciParser.ts` and
> `searchCollector.ts` (both have type-only imports, so they load as plain JS).

---

## 3. Overview

### 3.1 Components and layers

```mermaid
flowchart TB
  subgraph Presentation["Presentation (React)"]
    direction LR
    AP["features/analysis-page"]
    IMP["features/import"]
    B2D["features/board2d"]
    B3D["features/board3d (lazy)"]
    EB["features/eval-bar"]
    ML["features/move-list"]
    SUM["features/summary"]
    EG["features/eval-graph (P2)"]
  end

  STORE[("state/ (Zustand)<br/>game · analysis · cursor · viewMode")]
  DI["di/ (composition root)<br/>createContainer() + useContainer()"]

  subgraph Application["application/"]
    UC1["use-cases/importPgn"]
    UC2["use-cases/analyzeGame"]
    PORTS{{"ports/<br/>EngineAnalyzer · OpeningBook<br/>PgnParser · GameSource"}}
  end

  subgraph Domain["domain/ (pure, framework-free)"]
    EVAL["evaluation<br/>normalizeScore · cpToWinPercent"]
    CLS["classification<br/>pipeline · rules · sacrifice"]
    ACC["accuracy<br/>moveAccuracy · gameAccuracy"]
    CHESS["chess<br/>material · SEE · position"]
    CFG["config<br/>AnalysisConfig (§3.7)"]
    ANA["analysis<br/>buildClassificationInputs"]
  end

  subgraph Infrastructure["infrastructure/ (adapters)"]
    SF["engine/StockfishWorkerEngine<br/>+ uciParser"]
    PGN["pgn/ChessJsPgnParser"]
    BOOK["opening/StaticOpeningBook"]
    SRC["game-sources/Lichess · ChessCom (P2)"]
  end

  WORKER[["Web Worker<br/>stockfish-19-lite-single.js + .wasm"]]

  Presentation --> STORE
  Presentation --> DI
  DI --> UC1 & UC2
  DI -. instantiates .-> SF & PGN & BOOK & SRC
  UC1 & UC2 --> PORTS
  UC1 & UC2 --> Domain
  SF & PGN & BOOK & SRC -. implement .-> PORTS
  SF --> WORKER
  Infrastructure --> Domain
```

Phase 3 adds features (`account`, `history`, `retry`, `explanations`), stores, three ports (`AccountApi`,
`GameHistoryRepository`, `ExplanationProvider`) and their adapters (`infrastructure/backend`, `infrastructure/llm`):
see [`docs/architecture-diagrams.md` §9](./docs/architecture-diagrams.md#9-phase-3-components), and §15.1 for the
backend.

### 3.2 Data flow: from import to display

```mermaid
flowchart LR
  A["Pasted PGN / .pgn file"] --> B["importPgn()<br/>ChessJsPgnParser"]
  B --> C["GameRecord<br/>(plies, FEN before/after,<br/>legalMovesCount, clocks)"]
  C --> S1[("store.loadGame()")]
  S1 --> D["useRunAnalysis()"]
  D --> E["analyzeGame()"]
  E --> F["N+1 engine searches<br/>MultiPV=2, depth D"]
  F --> G["PositionEvaluation[]"]
  E --> H["OpeningBook.isBookPosition()<br/>→ bookFlags[]"]
  G & H --> I["buildClassificationInputs()<br/>→ ClassificationInput[] (§3.1)"]
  I --> J["classifyMove() × N<br/>§3.3 pipeline"]
  J --> K["moveAccuracy() + gameAccuracy()<br/>§3.5"]
  K --> L["GameAnalysis"]
  L --> S2[("store.analysisSucceeded()")]
  S2 --> V1["Board2D / Board3D<br/>badges, best-move arrow"]
  S2 --> V2["EvalBar (White Win%)"]
  S2 --> V3["MoveList"]
  S2 --> V4["SummaryTable"]
  S2 --> V5["EvalGraph (P2)"]
```

### 3.3 Sequence: analysing and classifying one move (ply *i*)

```mermaid
sequenceDiagram
  autonumber
  participant UC as analyzeGame
  participant ENG as StockfishWorkerEngine
  participant W as Stockfish Worker
  participant BK as OpeningBook
  participant BI as buildClassificationInputs
  participant P as classifyMove (pipeline)
  participant ACC as moveAccuracy

  UC->>ENG: analyzePosition(FEN_i, {multiPv:2, depth})
  ENG->>W: position fen FEN_i / go depth D
  W-->>ENG: info ... multipv 1 score cp X pv m1 ...
  W-->>ENG: info ... multipv 2 score cp Y pv m2 ...
  W-->>ENG: bestmove m1
  ENG-->>UC: PositionEvaluation_i (lines 1..2, side-to-move POV)
  UC->>ENG: analyzePosition(FEN_i+1, ...)
  ENG-->>UC: PositionEvaluation_i+1 (or terminal if mate/stalemate, no search)
  UC->>BK: isBookPosition(FEN_i+1)
  BK-->>UC: bookFlag_i
  UC->>BI: evaluations + bookFlags
  Note over BI: best1 = norm(lines_i[0], player)<br/>best2 = norm(lines_i[1], player)<br/>evalAfter = norm(best(i+1), opponent) = −score
  BI-->>UC: ClassificationInput_i
  UC->>P: classifyMove(input_i, config)
  Note over P: computeMetrics → winBefore, winAfter, ΔWin%, gap<br/>1 Theory → 2 Mate/edge cases → 3 Brilliant (SEE)<br/>→ 4 Critical → 5 Best → 6 ΔWin% thresholds
  P-->>UC: {classification, reason, metrics, decidedBy}
  UC->>ACC: moveAccuracy(ΔWin%)
  ACC-->>UC: per-move accuracy
```

---

## 4. Layers and the dependency rule

| Layer | Role | May import | May **not** import |
| --- | --- | --- | --- |
| `domain/` | Pure business rules: Win%, classification, SEE, accuracy, config, types | `domain/**`, `chess.js` | `application`, `infrastructure`, `features`, `state`, `di`, `shared`, `app`, React, three, Zustand, Recharts, react-chessboard, stockfish |
| `application/` | Ports (interfaces) and use cases (orchestration) | `domain` | `infrastructure`, `features`, `state`, `di`, `app`, React and UI runtimes |
| `infrastructure/` | Concrete port adapters (Stockfish worker, chess.js PGN, JSON book, APIs) | `domain`, `application`, `shared/config` | `features`, `state`, `di`, `app` |
| `di/` | Composition root: the **only** place that knows concrete classes | everything | — |
| `state/` | Zustand store (UI state + results) | `domain` (types) | — |
| `features/` | React components per feature | `domain`, `application` (types), `state`, `di`, `shared` | `infrastructure` (adapters come through `useContainer()`) |
| `shared/` | UI primitives, theme, env, formatting | `domain` (types) | — |
| `app/` | Entry point, providers | everything | — |

**Enforcement:** `eslint.config.js` → `no-restricted-imports` per layer. **Proof that the rule fires:** deliberate
violation files produced 6 errors and were then deleted. They imported `react`, `@/di`, `../infrastructure/...`
and `../shared/...` from `domain/`, and `@/infrastructure/...` from `application/` and from `features/`.

> The domain's utility folder is `domain/common/`, not `domain/shared/`. The `**/shared/**` pattern that stops the
> domain from importing `src/shared/` would otherwise block it. Do not rename it.

**Constraints made structural rather than documented:**

- **Config is a parameter, not a global.** Rules receive `RuleContext.config`. To test a threshold, build a config
  with `makeConfig({...})`; no module mocking is needed.
- **`analyzeGame` has no access to the store.** It returns a `GameAnalysis` and reports progress through a
  callback. The `useRunAnalysis` hook writes to the store, which keeps the use case testable with `FakeEngine`.
- **The last pipeline rule is total.** The `ClassificationPipeline` type requires a `NamedRule<TotalRule>` in last
  position, so a pipeline that might decide nothing does not compile.
- **The style table is exhaustive.** `Record<Classification, ClassificationStyle>`: adding a category without a
  style does not compile.

---

## 5. Directory structure

```
chess-analysis/
├── requirements.md                  # Specification (functional source; never reformat)
├── architecture.md                  # This document
├── README.md
├── package.json                     # scripts: dev, build, check, test, lint, book:build, fixture:record, postinstall
├── .nvmrc                           # 24.15
├── vite.config.ts                   # React, Tailwind, @/ and @tests/ aliases, opt-in COOP/COEP, Vitest projects
├── tsconfig.json                    # references: app / test / node
├── tsconfig.app.json                # application code (no Node types)
├── tsconfig.test.json               # tests (Node + Vite types)
├── tsconfig.node.json               # vite.config.ts
├── eslint.config.js                 # strictTypeChecked + layer boundaries
├── .prettierrc.json / .prettierignore   # *.md ignored (protects requirements.md)
├── .env.example                     # VITE_ENGINE_FLAVOR, VITE_ENGINE_DEPTH, public API URLs
├── Dockerfile / docker-compose.yml / .dockerignore
├── docker/nginx.conf.template       # envsubst template: SPA + /api and /ollama reverse proxies (P3)
├── server/                          # P3 backend, its own package (see §15.2 for its tree)
├── data/openings/{a..e}.tsv         # lichess-org/chess-openings (CC0, commit in SOURCE.md): eco, name, pgn
├── scripts/
│   ├── copy-engine.mjs              # postinstall: stockfish → public/engine/ (+ GPL license)
│   ├── build-opening-book.mjs       # TSV → src/infrastructure/opening/data/book.json (EPD keys)
│   └── record-fixture.mjs           # real Stockfish in Node → tests/fixtures/evaluations/*.json (+ meta)
├── public/engine/                   # (generated, gitignored) stockfish-19-lite-single.{js,wasm}, Copying.txt
├── tests/
│   ├── fixtures/games/opera-game.pgn
│   ├── fixtures/evaluations/opera-game.sf19-lite.d16.json   # { meta, evaluations }
│   ├── helpers/factories.ts         # makeInput(), makeConfig(), cp(), mate()
│   ├── helpers/FakeEngine.ts        # deterministic EngineAnalyzer that records calls, streams progress
│   ├── helpers/fixtures.ts          # readFixture(), readEvaluationFixture()
│   ├── helpers/scriptedFetch.ts     # fetch double for the game sources
│   └── integration/                 # analyzeGame, detectOpening, retryAndExplain (P3)
└── src/
    ├── app/                         # main.tsx (composition root + ErrorBoundary), App.tsx
    ├── di/                          # container.ts, ContainerContext.tsx, context.ts, useContainer.ts
    ├── state/                       # analysisStore, selectors; P3: sessionStore, uiStore, retryStore,
    │                                # llmStore, broadcastStore
    ├── styles/index.css             # Tailwind 4 @theme (§2.2 colours) + Liquid Glass utilities
    ├── domain/
    │   ├── common/                  # errors (DomainError, NotImplementedError…), math (means, std-dev)
    │   ├── chess/                   # types (Fen, UciMove…), material, position (EPD, uciToSan), see (SEE),
    │   │                            # pieceTracking (stable piece ids for 3D animation)
    │   ├── evaluation/              # EngineScore, NormalizedEval, cpToWinPercent, normalizeScore
    │   ├── config/                  # AnalysisConfig, DEFAULT_ANALYSIS_CONFIG, createAnalysisConfig
    │   ├── game/                    # GameRecord, PlyRecord, PlayerInfo, Opening, manualGame, toPgn (P3)
    │   ├── retry/                   # P3: selectRetryItems, judgeRetryAttempt (re-uses the §3.3 pipeline)
    │   ├── classification/
    │   │   ├── types.ts             # Classification, ClassificationInput, Metrics, rule types
    │   │   ├── metrics.ts           # computeMetrics()
    │   │   ├── pipeline.ts          # CLASSIFICATION_PIPELINE + classifyMove()
    │   │   ├── sacrifice.ts         # detectSacrifice() (§3.4)
    │   │   └── rules/               # theory, mateEdgeCase, brilliant, critical, best, threshold
    │   ├── accuracy/                # moveAccuracy (§3.5.12), gameAccuracy + volatility (§3.5.13-14)
    │   └── analysis/                # PlyAnalysis, GameAnalysis, buildClassificationInputs, summarize
    ├── application/
    │   ├── ports/                   # EngineAnalyzer, OpeningBook, PgnParser, GameSource;
    │   │                            # P3: Backend (BackendError), AccountApi, GameHistoryRepository,
    │   │                            # ExplanationProvider + LlmSettingsStore
    │   └── use-cases/               # importPgn, analyzeGame, detectOpening, importRemoteGames;
    │                                # P3: savedGames, retryMove, explainMove
    ├── infrastructure/
    │   ├── engine/                  # StockfishWorkerEngine, uciParser, searchCollector
    │   ├── pgn/                     # ChessJsPgnParser
    │   ├── opening/                 # StaticOpeningBook + data/book.json
    │   ├── game-sources/            # LichessGameSource, ChessComGameSource, http (privacy-safe fetch)
    │   ├── backend/                 # P3: ApiClient, HttpAccountApi, HttpGameHistoryRepository
    │   └── llm/                     # P3: OllamaExplanationProvider, LocalStorageLlmSettingsStore
    ├── features/
    │   ├── analysis-page/           # AnalysisPage (2-column layout), useRunAnalysis, useKeyboardNavigation
    │   ├── import/                  # ImportPanel (tabs), PgnImportForm, RemoteGamesImport, PositionSetupForm
    │   ├── board2d/                 # Board2D (react-chessboard + tint + badges + arrow), useManualMove
    │   ├── board3d/                 # Board3D (lazy, r3f), cameraPresets, boardGeometry, pieceGeometries
    │   ├── eval-bar/                # EvalBar
    │   ├── move-list/               # MoveList
    │   ├── summary/                 # SummaryTable
    │   ├── eval-graph/              # EvalGraph (lazy, Recharts), evalGraphData
    │   ├── report-export/           # reportCard (canvas drawing), ExportReportButton
    │   ├── account/                 # P3: AuthDialog, AccountMenu, useSessionBootstrap
    │   ├── history/                 # P3: HistoryPage, SaveAnalysisButton, useOpenSavedGame
    │   ├── retry/                   # P3: RetryBoard, RetryPanel, RetryLauncher, useRetryAttempt
    │   └── explanations/            # P3: ExplainMove, LlmSettingsDialog, useLlmBootstrap
    └── shared/
        ├── config/env.ts            # validated loadEnv(), EnvConfigError (names only)
        ├── theme/classificationStyles.ts
        ├── lib/                     # formatEval, downloadBlob
        └── ui/                      # GlassPanel, ClassificationBadge, ErrorBoundary, Modal (P3)
```

**Conventions:** unit tests are **co-located** (`*.test.ts` next to the code); integration tests and fixtures live
under `tests/`. Each domain and application module has an `index.ts` barrel. Imports use `@/…`.

---

## 6. Modules and responsibilities

Scaffold status: ✅ implemented and tested · 🧩 typed stub with `TODO(dev-wizard)` and `it.todo` tests · 🔜 later phase.

### 6.1 Import — `application/use-cases/importPgn` + `infrastructure/pgn/ChessJsPgnParser` ✅

- `split()` splits a multi-game file; `parse()` builds an immutable `GameRecord` with `fenBefore`, `fenAfter`,
  `uci` (LAN), `san`, `legalMovesCount` (§3.1) and `clockMs` (from `[%clk]` comments).
- Errors: `PgnParseError`. Upload limit: 2 MB (`PgnImportForm`).
- The form only knows the `importPgn` use case, injected through `useContainer()`.
- ✅ P2 `GameSource` adapters (`infrastructure/game-sources`), behind `listRecentGames(provider, username)` and
  `importRemoteGame(summary)`:
  - **Lichess**: `GET /api/games/user/{u}?max=20&pgnInJson=true&clocks=true&opening=true` (NDJSON, capped at 50).
    Non-standard variants are skipped (`fromPosition` is kept).
  - **Chess.com**: `GET /pub/player/{u}/games/archives`, then the newest 3 monthly archives, newest first. Only URLs
    under `/pub/player/{u}/games/` are followed; only `rules === 'chess'`.
  - **Privacy:** `credentials: 'omit'`, `referrerPolicy: 'no-referrer'`, `cache: 'no-store'`, and only an `Accept`
    header. Browsers do not let scripts set `User-Agent`, so the client identity is the browser's own; nothing about
    the user is sent. Both APIs send `Access-Control-Allow-Origin: *`.
  - **Errors:** `GameSourceError(provider, code)` with `invalid-username` (checked before any request), `not-found`,
    `rate-limited` (429, with `Retry-After` or 60 s, shown in the message), `network` (CORS or offline) and
    `bad-response`. An empty list is a normal result, shown as "No standard game found".
  - Picking a game calls `loadGame(game, { autoAnalyze: true })`, and the page starts the analysis.
- ✅ Manual entry / custom FEN (§2.1): `domain/game/manualGame.ts` builds a `GameRecord` (`source: 'manual'`) from a
  validated FEN (`createManualGame`) and from moves dropped on `Board2D` (`playManualMove`, which truncates the line
  when you play from an earlier move). The Board tab starts from the initial position or a FEN; the empty-state
  board also accepts drags. Promotions from a drag are to a queen.

### 6.2 Engine — `infrastructure/engine` ✅

- `StockfishWorkerEngine implements EngineAnalyzer`. **The Stockfish script is itself the worker**
  (`new Worker('/engine/stockfish-19-lite-single.js')`) and speaks UCI over `postMessage`, so the main thread
  never blocks.
- Protocol to implement (detailed in the file): `uci` → `uciok`, `isready` → `readyok`, then per position
  `setoption name MultiPV value N`, `position fen …`, `go depth D [movetime T]`. Collect the `info … multipv k …`
  lines (keep the deepest complete set) and resolve on `bestmove`. **One search at a time** (a promise queue).
  Cancellation sends `stop`, then rejects with `AbortError`.
- **Terminal positions** (mate, stalemate, draw) are detected with chess.js and returned with `terminal` set and
  `lines: []`, **without a search**.
- Flavors (`VITE_ENGINE_FLAVOR`): `lite-single` by default. A multi-threaded flavor is used only when
  `crossOriginIsolated === true`; otherwise it falls back to `lite-single`.
- `uciParser.ts` holds pure parsing (`parseInfoLine`, `parseBestMove`), testable without a worker. It ignores
  `lowerbound` / `upperbound` lines. `searchCollector.ts` keeps the deepest complete MultiPV set; it is shared with
  `scripts/record-fixture.mjs`.
- **Crash after boot** (P2): the running search and every queued search reject with `EngineCrashedError`, the
  transport is terminated, and `transport` / `initPromise` are reset so the next run re-boots a fresh worker.
- **Live progress** (P2): `analyzeGame` forwards `EngineProgress` as `onSearchProgress`; the label reads
  "Analysing position X / N · depth d / D".

### 6.3 Analysis orchestration — `application/use-cases/analyzeGame` ✅

1. `positions = gamePositions(game)` → **N+1 positions for N plies**.
2. Analyse each position sequentially (MultiPV, depth), with `done/total` progress and cancellation.
3. `bookFlags[i] = openingBook.isBookPosition(plies[i].fenAfter)`.
4. `buildClassificationInputs()` (domain, pure): `best1` / `best2` are lines 1 and 2 of position *i*, normalised
   `player-to-move`; `evalAfter` is the best score of position *i+1*, normalised `opponent-to-move` (negated).
5. `classifyMove()` per ply, then `moveAccuracy(ΔWin%)`, `whiteWinCurve`, `gameAccuracy()` and
   `countClassifications()` per colour.

**N+1 trade-off (D2):** `eval_after` for ply *i* is the search of position *i+1*. There is no dedicated
`searchmoves` search for the move played. This halves the cost at the price of slight search noise (ΔWin% is
floored at 0 by `max`). Lichess does the same.

### 6.4 Classification — `domain/classification` ✅

- `computeMetrics()` ✅: `winBefore = Win%(eval_1)`, `winAfter = Win%(eval_after)`, `winSecond`, `deltaWin`,
  `isBestMove` (UCI comparison), `secondMoveGap`.
- `CLASSIFICATION_PIPELINE` ✅: `theory → mate-edge-cases → brilliant → critical → best → win-loss-threshold`.
  `classifyMove()` returns `{classification, reason, metrics, decidedBy}`. `reason` is a machine-readable code
  for debugging and for the Phase 3 LLM explanations.
- `thresholdRule` ✅ is the reference rule. Lower bounds are inclusive: 2 → Okay, 5 → Inaccuracy, and so on.
- `theoryRule`, `mateEdgeCaseRule`, `brilliantRule`, `criticalRule`, `bestRule` ✅: each file holds the exact spec
  to implement, including decisions D3–D7 and D15.

### 6.5 Sacrifice and SEE — `domain/classification/sacrifice.ts` + `domain/chess/see.ts` ✅

- `attackedPieces(fenAfter, mover)`: the mover's pieces (excluding the king **and pawns**, D8) attacked by the
  opponent.
- `staticExchangeEvaluation(fen, square, defender)`: successive captures by the least valuable attacker, with
  rational stopping and x-rays. Implement it on a cloned chess.js board (`remove` / `put` + `attackers`). Pins are
  ignored, which is the standard SEE approximation.
- `detectSacrifice()`: `materialLoss = max(SEE) − value captured by the move` (D9), then the
  `brilliantMinMaterialLoss` threshold, tactical validation `ΔWin% ≤ brilliantMaxLoss`, and the §3.4.10 filters
  (promotion, equal trade, `evalBeforeCp > +400`).
- In `brilliantRule`, **check the cheap conditions first** (a, c, d) and run the SEE (b) last.

### 6.6 Accuracy — `domain/accuracy` ✅

- `moveAccuracy(Δ) = clamp(103.1668·e^(−0.04354·Δ) − 3.1669, 0, 100)` ✅.
  Plausibility check: Δ = 0 → 100; 2 → 91.4; 5 → 79.8; 10 → 63.6; 20 → 40.0.
- `volatilityWeights(whiteWinCurve, settings)`: population std-dev of White's Win% over a sliding window, one weight
  per ply, clamped to `[0.5, 12]`. The `'auto'` window is `clamp(floor(N/10), 2, 8)` (D12).
- `gameAccuracy()`: per colour, `round((weightedMean + harmonicMean) / 2, 1)` (D13). Theory moves are scored 100
  (`theoryMode: 'score-100'`, the default) or excluded. `plyAccuracy()` is shared by the per-ply display and the
  aggregate: under `score-100` a Theory ply shows 100; under `exclude` it shows its own accuracy, marked
  "not counted" (P2 fix).

### 6.7 Opening book — `OpeningBook` + `StaticOpeningBook` + `detectOpening` ✅

- Keyed by **EPD** (first 4 FEN fields), so transpositions are recognised (D11). Every position along a known line
  counts as book; only the final position of a line carries `{eco, name}`.
- Data: the full [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings) dataset (`a.tsv`–`e.tsv`,
  **CC0-1.0**, commit recorded in `data/openings/SOURCE.md`): 3,865 lines → 7,982 book positions.
  `scripts/build-opening-book.mjs` validates the columns, handles CRLF, and fails on two different names for the same
  position. Rebuild with `npm run book:build`.
- `detectOpening(game)` returns the **last named** position reached while every ply is still in book
  (`{eco, name, ply}`), or `null` (custom FEN, first move out of book). It feeds the header and the report card.
- Theory classification is driven by the same book: with the full data the Opera Game is Theory through `4.dxe5`.
- Loaded with a dynamic `import()` (separate `book-*.js` chunk, ~87 KB gzipped), shared by the analysis and the
  opening detection.

### 6.8 Global state — `state/` ✅

- `useAnalysisStore` (Zustand) holds `game`, `analysis`, `status`, `progress` (`done`, `total`, live `depth` /
  `targetDepth`), `error`, **`cursor`** (0 = initial position, *i* = after ply *i−1*), `orientation`, `viewMode`,
  `showBestMoveArrow`, `cameraPreset`, `opening`, `pendingAutoAnalysis`, and a stable `actions` object. The view
  preferences (orientation, view mode, arrow, camera preset) survive `loadGame` / `clearGame`.
  Selectors live in `selectors.ts`.
- Components subscribe through fine-grained selectors, so analysis progress does not re-render the board.
- P3 adds `savedGameId` (the history copy of the current analysis) and `loadAnalyzedGame()` (a saved analysis,
  shown without an engine run), plus small independent stores: `sessionStore` (`checking` / `anonymous` /
  `signed-in` / `unavailable`), `uiStore` (page `analysis` | `history`, open dialogs; no router: two screens, no
  deep links), `retryStore` (§6.13), `llmStore` (§16) and `broadcastStore` (quality, autoplay, auto camera, HUD).

### 6.9 2D UI — `features/board2d`, `eval-bar`, `move-list`, `summary`, `analysis-page` ✅ (shell)

- `Board2D`: position at the cursor; from and to squares tinted with the classification colour; **badge on the
  destination square** (`squareRenderer`); best-move arrow (`positions[cursor].lines[0]`). react-chessboard applies
  `squareStyles` only in its default renderer, so the custom `squareRenderer` applies them itself (P2 fix).
- `EvalGraph` (P2, lazy Recharts chunk): White Win% area, one dot per ply in the exact §2.2 colour (larger for
  notable categories), a tooltip with move, category and Win%, a cursor line; clicking jumps to that move.
- `ExportReportButton` (P2): draws a 1200 × 630 summary card (players, accuracies, ECO, the 9 categories, Win% curve)
  on a 2× canvas and downloads it as PNG. No dependency (`html-to-image` was not needed).
- `EvalBar`: height = **White's Win%**, consistent with the accuracy model. The label (`+1.4`, `M3`) depends on
  `formatEval()` ✅.
- `MoveList`: click to navigate, active move highlighted, one badge per move.
- `SummaryTable`: accuracy plus the count of all 9 categories, side by side.
- Keyboard navigation: ← →, Home, End, `F` (flip board). Ignored in fields, with modifier keys, on ARIA tabs, and
  when another handler already called `preventDefault()`.
- Layout: 2 columns from `lg` up (board + bar on the left, panel on the right), stacked on mobile. The move list
  scrolls only its own container, so stepping through moves on a phone never scrolls the board out of view.

### 6.10 3D UI — `features/board3d` ✅ (P2 + P3 broadcast mode)

- `Board3D` is a default export loaded with `React.lazy`. three.js downloads only on the first switch to 3D
  (Board3D chunk ≈ 977 KB, ≈ 261 KB gzipped). The post-processing stack is a **second** lazy chunk
  (`SceneEffects`, ≈ 136 KB) fetched only at medium/high quality. **Do not add a manual chunk group**: one was
  tried during verification, pulled React into the three chunk and forced it to preload on the first page.
- Reads the **same `cursor`** as `Board2D`, which makes the toggle lossless.
- P2 (done): procedural Staunton-style pieces (lathe profiles + extruded knight, cached per type), stable piece ids
  from `trackPieces()` for animation, coordinates on every side, 4 camera presets mirrored for Black, OrbitControls,
  classification badge as a canvas-texture **sprite** (drei `<Html>` renders empty here).
- P3 broadcast mode (done), split into small modules:

| Module | Role |
| --- | --- |
| `renderQuality.ts` | `low` / `medium` / `high` → dpr, shadow map size, reflections, post-processing, depth of field. Default `high` on ≥ 8 cores, else `medium` (`broadcastStore`). |
| `StudioBoard.tsx` | Studio lights (warm key spot with soft PCF shadows, cool rim spot, fill), matte floor, frame, one-texture lacquered surface with `MeshReflectorMaterial` (medium/high) or a clear-coated physical material (low). |
| `ScenePieces.tsx` | Satin ivory vs **glossy** black materials; moves with a hop; **captured piece knocked off** (delayed until the attacker lands, ballistic arc + tumble + fade, no physics engine); **king topples** on checkmate or a decisive result without mate (resignation, time). |
| `MomentHighlights.tsx` | Last-move tint, bobbing badge, pulsing emissive rings (tone mapping off so bloom catches them) on Brilliant / Critical / Blunder, red ring under a checked king. |
| `CameraDirector.tsx` | Eases to the preset; with **auto camera**, a forward step onto Brilliant / Critical / Blunder cuts to a close shot for 2.6 s, checkmate holds its shot; grabbing the board cancels. |
| `SceneEffects.tsx` | Bloom + vignette (medium), + depth of field focused on the board (high). |
| `broadcastMoments.ts` | Pure helpers (unit-tested): captures at a cursor, game end, checked king, dramatic moment ranking, `%clk` clocks with the `TimeControl` base, clock formatting, shot framing. |
| `broadcastOverlay.ts` | `buildOverlayData()` (players with titles/ratings, clocks, side to move, Win%, 8-move strip, result) **and** `paintBroadcastOverlay()` for the canvas. One model, drawn twice. |
| `BroadcastHud.tsx` | Liquid Glass DOM HUD: player cards, clocks (red under 30 s), thin eval bar, clickable move strip with badges. |
| `BroadcastToolbar.tsx` | Camera presets, auto camera, folded "Options": quality, autoplay speed, HUD, Showcase, Record clip, Record autoplay. |
| `useFullscreen.ts` | Fullscreen API on the board container (showcase = fullscreen + HUD + autoplay). |
| `useClipRecorder.ts` + `clipRecorder.ts` | `captureStream(30)` of a **2D compositing canvas** (WebGL frame + painted HUD) → `MediaRecorder`; MP4 (`avc1`) when supported, else WebM VP9/VP8; even dimensions, ≤ 1920 px, 8 Mbit/s, 5 min safety stop; file downloaded via `shared/lib/downloadBlob`. The WebGL canvas uses `preserveDrawingBuffer` so it can be copied outside the render loop. "Record autoplay" rewinds, plays the game and stops 3 s after the last move (to film the topple). |

- Autoplay itself (`features/analysis-page/useAutoplay.ts`) works in 2D and 3D: a ⏵⏵ button steps every
  `autoplayIntervalMs` and stops at the end.
- **Dev note:** `vite.config.ts` pre-bundles `recharts`, `three`, `@react-three/*` and `postprocessing`
  (`optimizeDeps.include`). Otherwise Vite discovers them on the first lazy import and reloads the page, which loses
  the loaded game.
- **Deviation from the P2 plan:** `@react-three/rapier` was **not** added. A rigid-body engine (WASM, ~2 MB) for
  two scripted effects (a captured piece leaving the board, a king tipping over) is out of proportion; the
  kinematic animations are deterministic, respect `prefers-reduced-motion` and cost nothing when idle.

### 6.11 Liquid Glass theme — `styles/index.css` + `shared/ui` ✅

- `@theme` tokens: surfaces, ink, accent and **the 9 §2.2 colours** (`--color-classification-*`). A test checks they
  match `CLASSIFICATION_STYLES`.
- `@utility glass` (panels) and `glass-hud` (3D overlays, monospace font): translucent tint,
  `backdrop-filter: blur() saturate()`, `inset 0 1px` specular edge, drop shadow.
- Accessibility: `prefers-reduced-transparency` → opaque surface; `prefers-reduced-motion` → animations off;
  visible focus; badges carry an `aria-label`.

### 6.12 Accounts and history UI — `features/account`, `features/history` ✅ (P3)

- `useSessionBootstrap` asks `GET /api/auth/me` once at startup: a user → `signed-in`; 401 → `anonymous`; any
  `unavailable` / `network` error → `unavailable`, and **every account control hides itself**. The static image
  (`docker run` of the web container alone, or any static host) therefore behaves exactly like Phase 2.
- `AuthDialog`: Liquid Glass `<dialog>` (`shared/ui/Modal`, native `showModal()` focus trap and Escape), sign-in
  and sign-up tabs, `autocomplete` hints for password managers, error codes mapped to plain messages (never which of
  e-mail/password was wrong).
- `SaveAnalysisButton` (next to "Export image"): anonymous → "Sign in to save"; signed in → `saveAnalysis()` then
  "✓ Saved to history" (`savedGameId`). Quota, expired session and payload-size errors are explained inline.
- `HistoryPage`: newest first, "Load more" keyset pagination, Open (restores game + analysis, no engine run),
  "Retry mistakes…" (as White / Black / both: opens the game **directly in retry mode**), Delete (confirmation).

### 6.13 Retry mode — `domain/retry`, `application/use-cases/retryMove`, `features/retry` ✅ (P3, §2.4)

```mermaid
sequenceDiagram
  actor U as User
  participant P as RetryBoard / RetryPanel
  participant S as retryStore
  participant UC as evaluateRetryAttempt
  participant E as EngineAnalyzer (shared worker)
  participant D as domain/retry + §3.3 pipeline
  U->>P: Retry mistakes (scope)
  P->>S: start(selectRetryItems(analysis, scope))
  S-->>P: item i: fenBefore, played move, best move, PV
  U->>P: drags a move
  P->>UC: {ply, uci, config}
  alt uci == best1
    UC-->>P: accepted, Best (no search)
  else other legal move
    UC->>E: search(fenAfter, depth, multiPv)
    E-->>UC: PositionEvaluation
    UC->>D: judgeRetryAttempt(ply, {uci, fenAfter, evalAfter}, config)
    D-->>UC: ClassifiedMove → accepted if Brilliant/Critical/Best/Excellent
    UC-->>P: outcome
  end
  P->>S: attempted / hint / reveal / next
```

- Queue: D21. Judgement: D20 (exactly the analysis pipeline, so "good enough" means the same thing everywhere).
- Hint outlines the piece to move; "Show answer" draws the engine move and its PV in SAN; the original mistake's
  squares stay tinted until solved. Progress chips show solved / revealed / skipped and allow jumping.
- The search uses the analysis's own `config` (depth, MultiPV) and the **same booted engine** as the analysis
  (`bootedEngine()` in the container). Leaving a position aborts its search.

---

## 7. Key interfaces and types

Faithful excerpts from the code (see the files for full JSDoc).

```ts
// domain/evaluation/types.ts — raw UCI score, from the SIDE TO MOVE's point of view
type EngineScore = { kind: 'cp'; value: number } | { kind: 'mate'; moves: number }; // moves 0 = side to move is mated

interface EngineLine { rank: number; move: UciMove; score: EngineScore; pv: readonly UciMove[]; depth: number }
interface PositionEvaluation { fen: Fen; depth: number; lines: readonly EngineLine[]; terminal: TerminalState | null }

// from ONE player's point of view (§3.2)
interface NormalizedEval { cp: number; mateFor: number | null; mateAgainst: number | null; winPercent: number }
type ScorePerspective = 'player-to-move' | 'opponent-to-move';

// domain/classification/types.ts
const CLASSIFICATIONS = ['brilliant','critical','best','excellent','okay','inaccuracy','mistake','blunder','theory'] as const;
type Classification = (typeof CLASSIFICATIONS)[number];

interface ClassificationInput {           // §3.1
  ply: number; color: Color; fenBefore: Fen; fenAfter: Fen; movePlayed: UciMove; legalMovesCount: number;
  best1: CandidateMove;                    // best_move_1 / eval_1
  best2: CandidateMove | null;             // best_move_2 / eval_2 (null if only one legal move)
  evalAfter: NormalizedEval;               // eval_after, POV of the player who just moved
  isBookMove: boolean; allPreviousInBook: boolean;
}
interface ClassificationMetrics { winBefore; winAfter; winSecond: number | null; deltaWin; isBestMove: boolean; secondMoveGap: number | null }
type PartialRule = (ctx: RuleContext) => ClassificationResult | null;
type TotalRule   = (ctx: RuleContext) => ClassificationResult;
type ClassificationPipeline = readonly [...(readonly NamedRule[]), NamedRule<TotalRule>];

// domain/analysis/types.ts
interface PlyAnalysis { ply: PlyRecord; input: ClassificationInput; result: ClassifiedMove; accuracy: number | null; bestMoveSan: string }
interface GameAnalysis {
  gameId: string; config: AnalysisConfig;
  positions: readonly PositionEvaluation[];   // N+1
  plies: readonly PlyAnalysis[];              // N
  whiteWinCurve: readonly number[];           // N+1
  accuracy: { w: number; b: number };
  summary: { w: PlayerSummary; b: PlayerSummary };   // accuracy + counts of the 9 categories
}

// application/ports
interface EngineAnalyzer {
  init(): Promise<EngineInfo>;
  analyzePosition(fen: Fen, settings: EngineSettings, o?: { signal?: AbortSignal; onProgress?: (p: EngineProgress) => void }): Promise<PositionEvaluation>;
  dispose(): void;
}
interface OpeningBook { isBookPosition(fen: Fen): boolean; lookup(fen: Fen): OpeningInfo | null }
interface PgnParser { parse(pgn: string, source?: GameSource): GameRecord; split(file: string): string[] }
interface GameSource { provider: 'chesscom' | 'lichess'; listRecentGames(username: string, o?: { max?: number; signal?: AbortSignal }): Promise<RemoteGameSummary[]> }
```

Phase 3 ports (`src/application/ports/`):

```ts
interface AccountApi {
  currentUser(o?: { signal?: AbortSignal }): Promise<AccountUser | null>; // null = signed out
  signUp(input: SignUpInput): Promise<AccountUser>;
  logIn(input: LogInInput): Promise<AccountUser>;
  logOut(): Promise<void>;
} // failures: BackendError(code)

interface GameHistoryRepository {
  save(request: SaveGameRequest): Promise<SavedGameSummary>;
  list(o?: { cursor?: string | null; limit?: number; signal?: AbortSignal }): Promise<HistoryPage>;
  get(id: string, o?: { signal?: AbortSignal }): Promise<SavedGamePayload>;
  remove(id: string): Promise<void>;
}

interface ExplanationProvider {
  listModels(baseUrl: string, o?: { signal?: AbortSignal }): Promise<LlmModel[]>;
  explain(connection: LlmConnection, prompt: ExplanationPrompt, o: StreamOptions): Promise<string>;
} // failures: ExplanationError(code); cancel: AbortError
```

---

## 8. Configurable constants (§3.7)

`domain/config/analysisConfig.ts`. The object is immutable (`deepFreeze`), validated by `createAnalysisConfig()`
(which throws `InvalidConfigError`), and **passed explicitly** to the pipeline. Keys carry a JSDoc `@spec <SPEC_NAME>`
annotation.

| Spec parameter | Key | Default | Role |
| --- | --- | --- | --- |
| MULTIPV | `engine.multiPv` | 2 | Number of variations; must be ≥ 2 |
| — | `engine.depth` | 16 (`VITE_ENGINE_DEPTH`) | Search depth per position |
| — | `engine.moveTimeMs` | `null` | Optional time cap |
| WIN_LOSS_EXCELLENT | `classification.winLossExcellent` | 2 | Δ < 2 → Excellent |
| WIN_LOSS_OKAY | `classification.winLossOkay` | 5 | Δ < 5 → Okay |
| WIN_LOSS_INACCURACY | `classification.winLossInaccuracy` | 10 | Δ < 10 → Inaccuracy |
| WIN_LOSS_MISTAKE | `classification.winLossMistake` | 20 | Δ < 20 → Mistake, otherwise Blunder |
| CRITICAL_SECOND_MOVE_GAP | `classification.criticalSecondMoveGap` | 15 | Win% gap between the 1st and 2nd lines |
| *(§3.3 step 4a)* | `classification.criticalMaxLoss` | 1 | Max Δ for a Critical move that is not the engine move |
| *(§3.3 step 4c)* | `criticalMinWinBefore` / `criticalMaxWinBefore` | 15 / 85 | Real-stakes band |
| BRILLIANT_MAX_WIN_BEFORE | `classification.brilliantMaxWinBefore` | 85 | No Brilliant if already winning |
| BRILLIANT_MIN_WIN_AFTER | `classification.brilliantMinWinAfter` | 40 | The move does not leave a lost position |
| *(§3.3 step 3a / §3.4.9)* | `classification.brilliantMaxLoss` | 2 | Max Δ for a Brilliant move |
| BRILLIANT_MIN_MATERIAL_LOSS | `classification.brilliantMinMaterialLoss` | 2 | Minimum SEE loss (points) |
| *(§3.4.10)* | `classification.sacrificeMaxAdvantageCp` | 400 | No sacrifice if eval_1 > +400 cp |
| *(§3.3 step 2)* | `missedMateBlunderBelow` | 60 | Missed mate → Blunder if Win% after < 60 |
| *(§3.3 step 2, D4)* | `missedMateStillWinningCp` | 500 | Missed-mate penalty cap |
| *(§3.3 step 2)* | `allowedMateMinWinBefore` | 20 | Allowed mate → Blunder if Win% before > 20 |
| *(§3.3 step 2, D6)* | `decidedPositionWinPercent` | 95 | "Decided position" band |
| *(technical)* | `zeroLossEpsilon` | 1e-9 | Tolerance for "ΔWin% == 0" |
| *(§3.5.11)* | `accuracy.theoryMode` | `'score-100'` | Theory scored 100 or excluded |
| *(§3.5.13)* | `accuracy.volatilityWindow` | `'auto'` | Window size (D12) |
| *(§3.5.13)* | `minVolatilityWeight` / `maxVolatilityWeight` | 0.5 / 12 | Weight bounds |
| *(§3.5.14)* | `accuracy.decimals` | 1 | Final rounding |

Validated invariants: Δ thresholds strictly increasing within (0, 100]; percentages within [0, 100];
`criticalMin ≤ criticalMax`; `decidedPositionWinPercent > 50`; window `'auto'` or an integer ≥ 2;
`0 < minWeight ≤ maxWeight`.
Planned: a settings screen that calls `createAnalysisConfig(overrides)` and persists to `localStorage`.

**Environment configuration** (`shared/config/env.ts`, `.env.example`): only **public** `VITE_*` variables (engine
flavor, depth, API URLs). `loadEnv()` throws `EnvConfigError` listing the **names** of invalid variables, never
their values. No secrets in the client, ever.

---

## 9. Error handling

| Level | Mechanism |
| --- | --- |
| Domain | `DomainError` (with code), `InvalidConfigError`, `InvalidPositionError`, `NotImplementedError` (stubs) |
| Ports | `PgnParseError`; engine: rejects with `DOMException('AbortError')` on cancel |
| Use cases | Errors propagate; the `useRunAnalysis` hook ignores `AbortError` and writes other errors to `store.error` |
| Rendering | Global `ErrorBoundary` (`app/main.tsx`) with a reset button |
| Startup | `loadEnv()` (names only); the container is built **outside React**, so StrictMode's double mount never spawns two workers |
| Backend (P3, client side) | `ApiClient` maps every failure to `BackendError(code)`: server codes are kept; 502/503/504 or a non-JSON 404 → `unavailable` (no backend: account UI hidden); fetch failure → `network`; `AbortError` passes through. `unauthorized` anywhere signs the user out locally. |
| LLM (P3) | `ExplanationError(code)`: `invalid-url`, `unreachable` (not running, CORS, proxy 5xx — message names `OLLAMA_ORIGINS`), `model-not-found`, `server` (incl. `{error}` lines inside the stream), `bad-response`; cancel → `AbortError`, partial text kept. |
| Backend (P3, server side) | §15.6: one JSON error envelope, no stack traces or internal messages in responses. |

---

## 10. Testing strategy

| Vitest project | Environment | Scope | Examples present |
| --- | --- | --- | --- |
| `unit` | node | `src/{domain,application,infrastructure,shared,state}/**/*.test.ts`, `src/features/**/*.test.ts` (pure UI helpers) | Win%, accuracy (incl. per-ply Theory in both modes), config, pipeline, SEE, sacrifice, manual games, piece tracking, UCI parser, engine adapter (incl. crash recovery), game sources (`scriptedFetch`), book, use cases, store, graph data, report card, 3D geometry |
| `integration` | node | `tests/integration` | `analyzeGame` with `FakeEngine` and the recorded fixture (Theory modes, progress forwarding, metadata); `detectOpening` on the full book |
| `ui` | jsdom | `src/features/**/*.test.tsx` | `SummaryTable`, `RemoteGamesImport`, `useKeyboardNavigation`; P3: `AuthDialog`, `LlmSettingsDialog`, `RetryPanel` |
| backend | node + real PostgreSQL | `server/**/*.test.ts` | §15.7 |

**Status (Phase 3):** **286 frontend tests in 42 files** pass (unit 242, integration 29, ui 15) and **53 backend
tests in 7 files**; no `it.todo` left. Details: [`docs/testing.md`](./docs/testing.md).

**Rules:**

1. **Each spec rule gets at least one test**, built with `makeInput()` / `cp()` / `mate()` / `makeConfig()`.
   No real engine in unit tests.
2. **Property tests** for invariants: symmetric Win%, monotonic accuracy, no Blunder in the decided band (D6), and
   per-colour counts summing to that colour's number of plies.
3. **Domain plausibility:** beyond the tests, run the pipeline on a real game and read the output as a chess
   player would. Expect an accuracy of 55–85 for a ~1500-rated game. The Opera Game shows Theory through
   4.dxe5 (full book).
4. Coverage (`npm run test:coverage`) is measured on `domain/` and `application/`. Target: ≥ 90% on `domain/`.
5. Fixture refresh: `npm run fixture:record` re-records the Stockfish evaluations with the metadata.
6. 🔜 A Playwright E2E test (import → analysis with the real `lite-single` engine → filled table). Phase 2 was
   verified manually in Chrome instead (real worker, cancel, Lichess import, 3D, export, 390 px layout).

---

## 11. Performance, security, licensing

- **Analysis cost:** N+1 searches at depth 16 with `lite-single`. An 80-ply game should take on the order of a
  minute depending on the machine (to be measured in P1). Levers: `moveTimeMs`; a multi-threaded flavor behind
  COOP/COEP; an IndexedDB cache keyed by `gameId + config` (P2).
- **COOP/COEP** (multi-threaded flavors only): enable with `VITE_CROSS_ORIGIN_ISOLATED=true` in dev and in
  `nginx.conf` in production. `require-corp` blocks third-party images without CORP (such as Chess.com avatars):
  use `credentialless` or proxy those images.
- **Security:** PGN is processed only by chess.js and never injected as HTML (React escapes it). Upload size is
  capped. The public APIs are read-only and need no token. `nosniff` and `Referrer-Policy` headers are set. Add a
  CSP before production: `script-src 'self' 'wasm-unsafe-eval'` (required by WASM) and `worker-src 'self'`.
- **Phase 3 security** (backend, sessions, CSRF, CORS, rate limits, secrets): see §15.4–§15.5. LLM privacy: §16.
- **Licensing:** `stockfish` is **GPL-3.0**. The binary ships unmodified (`public/engine/` with `Copying.txt`) and
  talks UCI from a separate worker. The UI still needs **a link to the Stockfish source code and license** (an
  "About" footer). Everything else: chess.js (BSD-2); react-chessboard, three and Zustand (MIT); lichess opening
  data (CC0). See O3.

---

## 12. Interpretation decisions (Dn) and open points (On)

### Decisions made (implement as written; each is referenced in the code)

| # | Topic | Decision |
| --- | --- | --- |
| D1 | Score perspective | The engine reports the side-to-move score; a single function, `normalizeScore(score, perspective)`, converts it. `mate 0` means the side to move is mated. |
| D2 | `eval_after` | −(best score of position *i+1*), at the same depth. N+1 searches in total. |
| D3 | "Optimal mate path" (step 2) | `isBestMove` OR `mateFor_after ≤ mateFor_before − 1` → Best; otherwise Excellent. |
| D4 | **Missed mate: contradiction in the spec** | The spec requires Win%\_after < 60 for Blunder, then caps the penalty when eval\_after ≥ +500 cp. But Win%(+500) = 86.3%, and Win% < 60 implies roughly < +104 cp, so the cap is **unreachable** as written. Chosen reading: Win%\_after < 60 → **Blunder**; else eval\_after ≥ +500 cp → **Inaccuracy**; else (60–86%) → **Mistake**. |
| D5 | Allowed mate | Applies only if `best1` was not already a mate against the player and Win%\_before > 20. |
| D6 | Decided positions | No dedicated logic. If both Win% are > 95 (or both < 5), ΔWin% < 5 by construction and the mate sub-rules cannot fire. Pinned by a property test. |
| D7 | Critical, "saving a forced mate" | `best2` is a mate against the player and `best1` is not. In that case the [15, 85] band is lifted. |
| D8 | "Key pawns" in §3.4.7 | Pawns are excluded from the scan: a pawn is worth 1 < 2 = `brilliantMinMaterialLoss`, so it can never qualify on its own. |
| D9 | Net material loss | `max(SEE over exposed squares) − value captured by the move`. Example: Opera Game 10.Nxb5, 3 − 1 = 2. |
| D10 | Multi-game PGN | P1: first game. P2: game picker. |
| D11 | Book | Position-based (EPD), so transpositions count. Theory requires **all** previous plies of the game to be Theory. |
| D12 | Volatility window | `'auto'` = `clamp(floor(N/10), 2, 8)` (lichess). The spec suggests 4–6, which can be set in the config. The curve is White's Win% per position. |
| D13 | Final aggregation | Arithmetic mean of the weighted mean and the harmonic mean (lichess), rounded to 1 decimal. |
| D14 | Default engine | `lite-single`, depth 16, MultiPV 2. |
| D15 | Sacrifice that keeps a mate | Step 2 runs before step 3, so a queen sacrifice that keeps a forced mate is **Best**, not Brilliant (Opera Game 16.Qb8+). This follows the spec literally; see O1. |
| D16 | "ΔWin% == 0" | Compared with `zeroLossEpsilon = 1e-9`. |
| D17 | Sessions (P3) | Server-side sessions in PostgreSQL behind an **httpOnly cookie**, not JWTs in JS storage (§15.4). |
| D18 | CSRF (P3) | `SameSite=Strict` + JSON-only bodies + `Origin` allowlist (fallback `Sec-Fetch-Site`) instead of tokens (§15.4). |
| D19 | Saved payload (P3) | The client sends the PGN **and** the full `GameRecord` + `GameAnalysis` JSON (`schemaVersion: 1`); opening a saved game never re-runs the engine. The server validates the envelope and metadata, stores `game`/`analysis` as `jsonb`, and the client re-validates the structure on load (`restoreSavedGame`). |
| D20 | Retry acceptance (P3) | An attempt passes if the §3.3 pipeline, run with the original best1/best2 and a fresh search of the attempted position (D2 method), classifies it **Brilliant, Critical, Best or Excellent** (ΔWin% < 2). The engine move is accepted without a search. Promotion in retry auto-queens. |
| D21 | Retry queue (P3) | Mistakes and Blunders of the chosen side, in game order, **excluding plies whose move is the engine's best** (O8). |
| D22 | LLM transport (P3) | Browser → Ollama directly by default (`OLLAMA_ORIGINS` needed); `/ollama` same-origin proxy in Vite dev and nginx as an option (§16). |
| D23 | LLM input (P3) | Only engine facts: FEN before, move SAN, classification + rule, best move SAN, PV (≤ 8 plies, SAN), evals and Win% before/after, ΔWin%, critical gap. No PGN comments, names or other free text (prompt-injection surface). |
| D24 | 3D physics (P3) | Kinematic animations instead of a physics engine (§6.10). |
| D25 | Clip format (P3) | MP4 when `MediaRecorder` supports it, otherwise WebM; the HUD is painted into the clip. |

### Open points (for the product owner; defaults applied in parentheses)

- **O1:** Should mating sacrifices (D15) be able to score Brilliant? If yes, add a sacrifice sub-check to step 2's
  "mate kept" branch before returning Best. *(Default: no, literal spec.)*
- **O2:** Theory in accuracy: scored 100% or excluded? *(Default: `score-100`.)*
- **O3:** GPL compliance when distributing Stockfish: source link and license in the UI. Get a legal check before
  production.
- **O4:** Search noise. When the move played **is** `best_move_1`, ΔWin% can be > 0 because position *i+1* is
  searched separately. The classification stays Best (step 5), but accuracy drops slightly. Should Δ be forced to 0
  for accuracy in that case? *(Default: no, lichess behaviour.)*
- **O5:** "web (and/or mobile)": P1 is responsive web. An installable PWA is cheap to add in P2.
- **O6:** Default depth and time versus perceived duration: calibrate with real measurements in P1.
- **O7 (resolved in P3):** self-hosted Fastify + PostgreSQL backend (§15) instead of Supabase: one `docker compose`
  stack, no third-party account, the same Clean Architecture as the SPA. LLM: the owner chose a **local Ollama**
  model (§16), so no key and no LLM proxy are needed. Ports: `AccountApi`, `GameHistoryRepository`,
  `ExplanationProvider`.
- **O8:** Horizon effect. At a modest depth, the search before a move can miss a mate that the search after it finds,
  so the engine's own best move is rated a Blunder by the "allowed mate" rule (Opera Game 15…Nxd7 at depth 10).
  Retry mode skips such plies (D21); should the classifier force Best when `isBestMove`? *(Default: no, literal
  spec; related to O4.)*
- **O9:** Account lifecycle (password reset by e-mail, account deletion, e-mail verification) is not in the spec
  and not implemented. *(Default: out of scope; deleting a user cascades to sessions and games in the schema.)*

---

## 13. Phase breakdown

### Phase 1 — MVP ✅. Implementation order (historical)

| # | Task | Files | Done when |
| --- | --- | --- | --- |
| 1 | UCI parser | `infrastructure/engine/uciParser.ts` | `uciParser.test.ts` todos converted and green |
| 2 | Stockfish adapter (init, search queue, MultiPV, terminal positions, cancellation) | `StockfishWorkerEngine.ts` | A FEN analyses manually in the browser; `stop` works |
| 3 | SEE + `attackedPieces` | `domain/chess/see.ts` | `see.test.ts` todos |
| 4 | `detectSacrifice` | `domain/classification/sacrifice.ts` | `sacrifice.test.ts` todos (Opera Game 10.Nxb5, 13.Rxd7) |
| 5 | Rules: theory, mate, brilliant, critical, best | `domain/classification/rules/*` | `pipeline.test.ts` todos, including the D6 property |
| 6 | `buildClassificationInputs` | `domain/analysis/` | Unit tests on scripted `PositionEvaluation`s |
| 7 | Volatility + `gameAccuracy` | `domain/accuracy/gameAccuracy.ts` | `gameAccuracy.test.ts` todos + plausibility check |
| 8 | `analyzeGame` orchestration | `application/use-cases/analyzeGame.ts` | `tests/integration/analyzeGame.test.ts` todos with `FakeEngine` |
| 9 | `formatEval` + eval bar label | `shared/lib/formatEval.ts`, `EvalBar.tsx` | `+1.4`, `-M2`, `1-0` |
| 10 | UI polish: depth setting, empty state, Stockfish license link | `features/*` | End-to-end demo on the Opera Game |

**Status:** ✅ done (154 tests at the end of Phase 1).

### Phase 2 — Integrations and convenience ✅ (234 tests)

| Item | Status |
| --- | --- |
| Fixes: per-ply Theory accuracy follows `theoryMode`; crash after boot recovered; live depth in the progress; Node ≥ 24.15 + `.nvmrc`; `fixture:record`; 2D last-move tint; mobile scroll | ✅ |
| `LichessGameSource` / `ChessComGameSource` + picker in the import panel, auto-analysis on pick | ✅ |
| Full book (lichess `a`–`e.tsv`, CC0) + ECO name in the header and the report card | ✅ |
| Clickable `EvalGraph` (Recharts) with dots in the category colours, synced with the cursor | ✅ |
| Report image export (canvas PNG; `html-to-image` not needed) | ✅ |
| 3D: procedural pieces, move animation, 4 camera presets, orbit / zoom, anchored badges, beveled board | ✅ (GLTF models replaced by procedural geometry) |
| Keyboard navigation, flip, manual entry from the start position or a FEN | ✅ |
| IndexedDB analysis cache; Playwright E2E test; PWA (O5) | 🔜 moved to a later phase |

### Phase 3 — Advanced features ✅ (286 frontend + 53 backend tests)

| Item | Status |
| --- | --- |
| Backend `server/` (Fastify, PostgreSQL, Kysely migrations): sign-up, login, logout, session; save / list (keyset pagination) / get / delete analysed games; argon2id, zod, rate limits, CSRF, locked CORS; tests on a real PostgreSQL (§15) | ✅ |
| Frontend: `AccountApi` / `GameHistoryRepository` ports + HTTP adapters, glass auth dialog, history page, "Save analysis"; fully usable anonymously and without a backend | ✅ |
| docker compose: `web` (nginx, proxies `/api` and `/ollama`), `api`, `postgres`, optional `ollama` (profile `llm`) | ✅ |
| Retry mode (§2.4): queue, drag-to-answer, engine judgement (D20), hint, reveal with PV, progress; from the analysis or straight from the history | ✅ |
| LLM explanations via local Ollama (§16): settings (URL, model picker, connection test, localStorage), streamed answer, cancel, error states; hidden until configured and reachable | ✅ (verified against a mock Ollama; no real model was available) |
| Cinematic 3D broadcast (§2.5): studio lights, reflections, glossy/matte pieces, bloom / DoF / vignette with a quality toggle, capture and king-topple animations, highlights, auto camera, glass HUD with `%clk` clocks, showcase fullscreen + autoplay, clip export (MP4/WebM) | ✅ (physics engine replaced by kinematic animation, D24) |
| IndexedDB analysis cache; Playwright E2E; PWA; password reset / account deletion (O9) | 🔜 later |

---

## 14. Getting started

```bash
npm install          # postinstall copies Stockfish into public/engine/
cp .env.example .env # optional: the defaults work
npm run dev          # http://localhost:5173
npm run check        # typecheck → lint → tests → build (must stay green on every PR)
```

Also: `npm run test:watch`, `npm run test:coverage`, `npm run book:build`, `npm run fixture:record`, `npm run format`.

Full stack (accounts, history, optional local LLM):

```bash
cp .env.example .env            # then set POSTGRES_PASSWORD (never commit .env)
docker compose up --build       # http://localhost:8080  (web + api + postgres)
docker compose --profile llm up -d && docker compose exec ollama ollama pull llama3.2:3b   # optional
```

Backend development: `npm run server:install`, a PostgreSQL (`DATABASE_URL`), `npm run server:dev` (port 3000;
Vite proxies `/api`), `npm run server:test` (starts a throwaway PostgreSQL by itself, §15.7), `npm run check:all`.

---

## 15. Backend — `server/` (Phase 3)

### 15.1 Scope and shape

A small, separately deployable Node service: **accounts** and **saved analyses**. It never runs the engine and
never sees anything the user did not explicitly save. It follows the same Clean Architecture as the SPA, enforced
by the same ESLint mechanism (`server/src/domain` ← `application` ← `infrastructure` / `http` ← `composition.ts`,
and neither package may import the other).

```mermaid
flowchart LR
  subgraph Browser
    SPA["SPA (React)<br/>HttpAccountApi · HttpGameHistoryRepository<br/>OllamaExplanationProvider"]
  end
  subgraph web["web (nginx-unprivileged :8080)"]
    STATIC["static SPA + /engine wasm"]
    PAPI["/api/ → api:3000<br/>(only the session cookie forwarded)"]
    POLL["/ollama/ → ollama:11434<br/>(Origin + Cookie stripped)"]
  end
  subgraph api["api (Fastify :3000, read-only FS, user node)"]
    HTTP["http/: routes · zod schemas · CSRF · session · errors"]
    APP["application/: AuthService · GameHistoryService · ports"]
    INFRA["infrastructure/: Pg*Repository (Kysely) · Argon2PasswordHasher"]
  end
  PG[("postgres:17<br/>users · sessions · analyzed_games")]
  OLL[["ollama (profile llm, optional)"]]
  SPA -->|same origin| STATIC
  SPA -->|fetch /api, cookie| PAPI --> HTTP --> APP --> INFRA --> PG
  SPA -. "fetch /ollama or http://localhost:11434" .-> POLL --> OLL
```

### 15.2 Directory structure

```
server/
├── package.json / tsconfig.json / tsconfig.build.json / vitest.config.ts / Dockerfile / .env.example
├── src/
│   ├── main.ts                 # env → db → migrations (RUN_MIGRATIONS) → listen; hourly session purge; graceful stop
│   ├── migrate.ts              # one-shot migration runner (npm run migrate)
│   ├── composition.ts          # wires repositories, hasher, clock and services into buildApp()
│   ├── config/env.ts           # zod-validated ServerConfig; ConfigError lists variable NAMES only
│   ├── domain/                 # types (User, Session, SavedGame…), AppError codes
│   ├── application/            # ports, AuthService, GameHistoryService (cursor codec, quota), sessionTokens
│   ├── infrastructure/
│   │   ├── db/                 # schema.ts (Kysely types), database.ts, migrations/2026_12_02_001_initial.ts
│   │   │   └── repositories/   # PgUserRepository, PgSessionRepository, PgGameRepository
│   │   └── security/           # Argon2PasswordHasher
│   └── http/                   # app.ts (buildApp), routes/{auth,games}.ts, schemas.ts, serializers.ts,
│                               # errors.ts, plugins/{csrf,session}.ts
└── test/                       # globalSetup (throwaway PostgreSQL), helpers, auth/games/security suites
```

### 15.3 Data model

```mermaid
erDiagram
  users ||--o{ sessions : has
  users ||--o{ analyzed_games : owns
  users {
    uuid id PK
    text email UK "lower-cased, trimmed (CHECK)"
    text password_hash "argon2id PHC string"
    text display_name "nullable"
    timestamptz created_at
  }
  sessions {
    char64 token_hash PK "SHA-256 of the cookie token"
    uuid user_id FK "ON DELETE CASCADE"
    timestamptz expires_at "indexed"
    timestamptz created_at
  }
  analyzed_games {
    uuid id PK
    uuid user_id FK "ON DELETE CASCADE"
    int schema_version
    text pgn
    jsonb game "GameRecord"
    jsonb analysis "GameAnalysis"
    text white_black_result_opening "denormalised list metadata"
    numeric accuracy_white_black "numeric(4,1)"
    int ply_count_depth
    timestamptz created_at "index (user_id, created_at desc, id desc)"
  }
```

- Migrations: Kysely `Migrator` with a **static** migration map (no filesystem scanning, works from `dist/`).
  `RUN_MIGRATIONS=true` applies them at start-up (compose); `npm run migrate` does it explicitly.
- History list: **keyset pagination** on `(created_at, id)` with an opaque base64url cursor; `limit` 1–50
  (default 20); the response carries `total` and `nextCursor`. Stable under concurrent inserts, O(log n) per page.
- Quota: `MAX_GAMES_PER_USER` (default 500) → `409 quota-exceeded`. Save body limit 8 MiB (other routes 64 KiB).
  Another user's game id answers **404**, never 403 (no existence oracle).

### 15.4 Authentication, sessions and CSRF — why httpOnly cookie sessions

**Choice (D17): opaque random session token in an `HttpOnly; Secure; SameSite=Strict; Path=/` cookie named
`__Host-chess_session`, mapped to a server-side row.** Rejected: JWT (or any token) in `localStorage` /
`sessionStorage` / JS memory.

| Concern | httpOnly cookie session (chosen) | Token in JS storage (rejected) |
| --- | --- | --- |
| XSS | Script cannot read the token; a successful XSS can act during the visit but cannot exfiltrate a long-lived credential | Any XSS (or compromised dependency) steals the token for its whole lifetime |
| Revocation | Logout / purge deletes the row: effective immediately | Stateless JWTs stay valid until expiry unless a denylist (state) is added anyway |
| CSRF | Must be handled (below) | Not applicable |
| Fit | The SPA and API share an origin behind nginx / the Vite proxy, so the cookie is first-party and `SameSite=Strict` costs nothing | Needed only for third-party or cross-site clients, which this app does not have |

Details:

- Token: 32 random bytes, base64url (43 chars); the database stores only its **SHA-256** (a DB leak yields no
  usable session). A new token on every login (no session fixation). TTL `SESSION_TTL_HOURS` (14 days), **sliding**:
  renewed when less than half remains. Expired rows are purged hourly.
- `__Host-` prefix (requires `Secure`, `Path=/`, no `Domain`): the cookie cannot be set or overwritten by a sibling
  subdomain. Browsers accept `Secure` cookies on `http://localhost`, so the default works locally (verified in
  Chrome). For plain HTTP on another host set `COOKIE_SECURE=false`, which switches to `chess_session` without
  `Secure`.
- Passwords: **argon2id** (m = 19 MiB, t = 2, p = 1: the OWASP baseline), 10–128 characters, e-mails normalised
  (trim + lower-case). Unknown e-mails run a dummy verification so login timing does not reveal which accounts exist;
  the error is the same `invalid-credentials` for both cases.
- **CSRF (D18), defence in depth without tokens:**
  1. `SameSite=Strict`: browsers do not attach the cookie to cross-site requests at all;
  2. the `text/plain` parser is removed: only `application/json` bodies are accepted (`415` otherwise), and a JSON
     content type cannot be sent cross-site without a CORS preflight, which CORS refuses;
  3. on unsafe methods the `Origin` header must be in `ALLOWED_ORIGINS`; without `Origin`, `Sec-Fetch-Site` must be
     `same-origin` / `none`; with neither header the caller is not a browser (curl) and cannot ride a victim's
     cookies. A synchroniser token would add state and client plumbing for no extra protection here.
- **CORS:** the SPA does not need CORS (same origin). The API answers CORS only for `ALLOWED_ORIGINS`, with
  credentials, methods `GET/POST/DELETE` and header `Content-Type` only.
- **Rate limiting:** global `API_RATE_LIMIT_MAX`/min per IP; `POST /api/auth/signup` and `/login` are limited to
  `AUTH_RATE_LIMIT_MAX` per `AUTH_RATE_LIMIT_WINDOW_MS` (10/min). The client IP comes from `X-Forwarded-For` only
  for `TRUST_PROXY_HOPS` hops (1 behind the bundled nginx, which **overwrites** the header with `$remote_addr`, so it
  cannot be spoofed from outside).

### 15.5 Hardening and secrets

- Helmet: `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'` (the API serves JSON only), CORP
  `same-origin`, HSTS and the other defaults. Every response is `Cache-Control: no-store`. The logger redacts
  `cookie`, `authorization` and `set-cookie`.
- nginx forwards **only** the session cookie to the API (a `map` on `$http_cookie`): cookies set by unrelated apps on
  the same host never reach the backend. It also accepts up to 64 KB of headers, because all `localhost` ports share
  one cookie jar in development and the 8 KB default answered `400` during verification.
- Containers: API runs as `node`, web as uid 101, both with read-only root filesystems (tmpfs for scratch and the
  rendered nginx config); only `web` publishes a port; PostgreSQL is reachable on the internal network only.
- **Secrets only via environment variables.** `POSTGRES_PASSWORD` is required by compose (`${VAR:?}`), set in a local
  `.env` that `.gitignore` excludes; `.env.example` and `server/.env.example` contain placeholders only. Configuration
  errors name the variable, never its value.

### 15.6 HTTP API

Summary (full reference: [`docs/backend-api.md`](./docs/backend-api.md)):

| Method | Path | Auth | Success |
| --- | --- | --- | --- |
| GET | `/api/health` | — | `200 {status:"ok"}` / `503` when the database is down |
| POST | `/api/auth/signup` | — (rate-limited) | `201 {user}` + cookie |
| POST | `/api/auth/login` | — (rate-limited) | `200 {user}` + new cookie |
| POST | `/api/auth/logout` | cookie | `204`, cookie cleared |
| GET | `/api/auth/me` | cookie | `200 {user}` / `401` |
| POST | `/api/games` | cookie | `201 {game: summary}` |
| GET | `/api/games?limit&cursor` | cookie | `200 {items, nextCursor, total}` |
| GET | `/api/games/:id` | cookie | `200 {game}` (payload included) |
| DELETE | `/api/games/:id` | cookie | `204` |

Errors always use `{ "error": { "code", "message", "issues"? } }` with codes `validation` / `bad-request` (400), `unauthorized`
(401), `csrf` (403), `not-found` (404), `email-taken` / `quota-exceeded` (409), `payload-too-large` (413),
`unsupported-media-type` (415), `rate-limited` (429), `internal` (500, generic message). The frontend `ApiClient`
maps them to `BackendError` (§9).

### 15.7 Backend tests

- `npm run server:test` (Vitest, `fileParallelism: false`). A `globalSetup` provides a **real PostgreSQL**:
  `TEST_DATABASE_URL` if set; otherwise a throwaway `postgres:17-alpine` container on a random port (tmpfs data);
  otherwise a temporary cluster via local `initdb`/`pg_ctl`. Migrations run once; tables are truncated between tests.
- Suites drive the real app through `app.inject()`: sign-up / login / logout / session expiry and renewal; games
  CRUD, pagination, quota, isolation between users; security (CSRF origins, `Sec-Fetch-Site`, JSON-only, CORS,
  rate limits, cookie attributes, headers). Unit tests cover env parsing, the CSRF predicate, the cursor codec and the
  hasher. **53 tests.**

---

## 16. LLM explanations — local Ollama (Phase 3)

**Decision (owner, replaces the earlier hosted-API plan):** explanations are generated by a **local** model served by
[Ollama](https://ollama.com). No API key exists, nothing is sent to a third party, and the feature costs nothing.

- Port `ExplanationProvider` (`listModels(baseUrl)`, `explain(connection, prompt, {onText, signal})`); adapter
  `OllamaExplanationProvider`: `GET {baseUrl}/api/tags`, `POST {baseUrl}/api/chat` with `stream: true`, read as
  **NDJSON** with a `ReadableStream` reader (lines re-assembled across chunks, `{error}` lines surfaced, `done: true`
  ends). Options `temperature 0.3`, `num_predict 400`. Requests use `credentials: 'omit'` and no referrer.
- Use case `explainMove`: builds the prompt from engine facts only (D23) and streams it. The system prompt asks for
  a concise coach-style explanation (3 to 5 sentences, SAN, no lists) that relies only on the given facts.
- Settings (`LocalStorageLlmSettingsStore`, key `chess-analysis.llm-settings.v1`): base URL (default
  `VITE_OLLAMA_BASE_URL`: `http://localhost:11434` for `npm run dev`, `/ollama` in the Docker image) and model. The
  dialog tests the connection, fills the model picker from `/api/tags` and preselects a small instruct model
  (llama3.2 → llama3.1 → qwen2.5 → qwen3 → mistral → llama3 → gemma → first).
- Visibility: until a model is saved **and** `/api/tags` answers with that model installed, the analysis panel only
  shows a discreet "Set up AI explanations (Ollama)…" link. A saved configuration is re-checked once at startup.
- Errors: §9 table. Cancelling (Stop, or moving the cursor) aborts the stream and keeps the partial text.

**Transport (D22) — why the browser calls Ollama directly by default, and why the proxy exists:**

| Option | How | Trade-off |
| --- | --- | --- |
| Direct (default for `npm run dev`) | `fetch('http://localhost:11434/api/chat')` | Ollama rejects unknown browser origins: start it with `OLLAMA_ORIGINS=http://localhost:5173` (or the app's origin). No server involved; works with a static deployment and with Ollama on the user's own machine. |
| `/ollama` same-origin proxy (Docker default, optional in dev) | nginx `location /ollama/` (or the Vite proxy) strips the prefix, **removes `Origin` and cookies**, disables buffering for streaming, 300 s timeout | No `OLLAMA_ORIGINS` needed; the optional compose service `ollama` (profile `llm`) is reachable only through it. Without it the route answers 502, which the UI reports as "no Ollama behind the proxy". |

Why not route it through the API: the backend would gain a heavy, slow dependency and see every prompt, for no
benefit, since the model runs next to the user anyway. **Privacy caveat:** the prompt contains the position and the
engine facts of the explained move only; whoever runs the configured Ollama URL receives them. Point the URL only at
an Ollama you trust (by default, your own machine).

