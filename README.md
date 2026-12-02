# Chess Analysis

> A chess game analyzer where the engine runs in your browser. Import a PGN or your Lichess / Chess.com games, let Stockfish 19 run locally, and get a per-move
> verdict in nine categories, a Win%-based accuracy score for each player, an interactive 2D/3D board, retry drills on
> your own mistakes, optional local-AI explanations, and an optional account to keep your analyses.

<!-- TODO: add screenshots: the 2D analysis view, the summary table, and the 3D board. -->

- Specification: [`requirements.md`](./requirements.md)
- Architecture, decisions and roadmap: [`architecture.md`](./architecture.md)
- Developer documentation: [`docs/`](./docs/) (algorithms, diagrams, engine integration, testing, backend API)
- Contributing: [`CONTRIBUTING.md`](./CONTRIBUTING.md)

**Version:** 0.3.0 (Phase 3: accounts and history, retry mode, local LLM explanations, 3D broadcast mode). No
changelog yet.

## Contents

- [Overview](#overview)
- [Features](#features)
- [Tech stack](#tech-stack)
- [Prerequisites](#prerequisites)
- [Installation](#installation)
- [Configuration](#configuration-environment-variables)
- [Full stack with Docker Compose](#full-stack-with-docker-compose)
- [AI explanations with Ollama](#ai-explanations-with-ollama)
- [Usage](#usage)
- [Scripts](#scripts)
- [Running tests](#running-tests)
- [Docker](#docker)
- [Deployment](#deployment)
- [API reference](#api-reference)
- [Architecture](#architecture)
- [How the analysis works](#how-the-analysis-works)
- [Configuration constants](#configuration-constants)
- [Project structure](#project-structure)
- [Licensing](#licensing)
- [Contributing](#contributing)

## Overview

Chess Analysis reviews a single game move by move. You paste or upload a PGN, and the app runs Stockfish 19 in a Web
Worker. Each move is then classified as Brilliant, Critical, Best, Excellent, Okay, Inaccuracy, Mistake, Blunder or
Theory, and each player gets an accuracy score based on the win-probability change of their moves.

The analysis runs in the browser: your games are never uploaded to analyse them. Without a backend the app is a
static single-page site that works from any static host. With the optional backend (`server/`, PostgreSQL) you can
create an account and save analyses to a personal history; the app stays fully usable without an account, and the
account features simply disappear when no backend answers.

It is aimed at players who want concrete feedback on their own games, and at developers who want a readable example
of a Clean Architecture chess app with a WebAssembly engine.

## Features

| Feature | Status |
| --- | --- |
| PGN import by paste or file upload (up to 2 MB). A multi-game file imports its first game. | Phase 1, done |
| Stockfish 19 WASM analysis in a Web Worker, MultiPV 2, depth selectable in the UI (10 to 22), live depth in the progress label | Done |
| Nine-category classification with the rule pipeline and sacrifice detection | Phase 1, done |
| Accuracy per player (lichess-style Win% model with volatility weighting); Theory per-move accuracy follows `theoryMode` | Done |
| 2D board with classification-tinted last move, badges, best-move arrow, eval bar, and move list | Done |
| Summary table: accuracy and count per category for both players | Phase 1, done |
| Keyboard navigation: ← → step, Home / End jump, F flip | Done |
| Cancel a running analysis; engine crash recovery (the next run re-boots the worker) | Done |
| Lichess and Chess.com import by username: pick a recent game, the analysis starts right away | Phase 2, done |
| Full opening book (lichess-org/chess-openings, CC0): ECO code and name in the header, book-driven Theory | Phase 2, done |
| Interactive evaluation graph (Recharts): White Win% curve, dots in the category colours, click to jump | Phase 2, done |
| Summary card export as a PNG image (1200 × 630, drawn on a canvas) | Phase 2, done |
| 3D board (react-three-fiber, lazy-loaded): animated pieces, 4 camera presets, orbit and zoom, floating badges | Phase 2, done |
| Manual entry: drag pieces from the start position or a custom FEN (Board tab) | Phase 2, done |
| Accounts (e-mail + password, httpOnly cookie session) and a history of saved analyses: save, browse, reopen, delete | Phase 3, done |
| Retry mode: replay your Mistakes and Blunders from the position before them, judged by the engine; hint, answer, progress; also from the history | Phase 3, done |
| AI explanations of a move by a **local** model (Ollama), streamed, with model picker and connection test | Phase 3, done |
| 3D broadcast mode: studio lighting, reflections, bloom / depth of field (quality toggle), capture and king-topple animations, highlights, automatic camera, glass HUD with clocks, fullscreen showcase with autoplay, video clip export (MP4 / WebM) | Phase 3, done |
| Autoplay (2D and 3D) | Phase 3, done |
| IndexedDB cache, installable PWA, Playwright end-to-end test, password reset | Planned |

The roadmap and its rationale are in [`architecture.md`](./architecture.md) §13.

## Tech stack

| Area | Choice |
| --- | --- |
| Language | TypeScript 6 in strict mode |
| UI | React 19, Tailwind CSS 4, a "Liquid Glass" theme |
| Build | Vite 8 |
| State | Zustand 5 |
| Chess rules | chess.js 1.4 |
| Engine | Stockfish 19 WASM (`stockfish` 19.0.1, GPL-3.0), run in a Web Worker |
| 3D | three.js 0.187, React Three Fiber 9, drei 10, @react-three/postprocessing 3 (lazy-loaded) |
| Backend (optional) | Node 24, Fastify 5, PostgreSQL 17, Kysely (migrations), zod, argon2id |
| Local LLM (optional) | Ollama (`/api/chat` streaming) |
| Charts (Phase 2) | Recharts 3 |
| Tests | Vitest 5, Testing Library, jsdom 31 |
| Lint and format | ESLint 10 with typescript-eslint (strict type-checked) and layer rules; Prettier 3 |
| Container | Node 24 build stage, `nginxinc/nginx-unprivileged` runtime |

## Prerequisites

- **Node.js 24.15 or newer** (`engines: ">=24.15"`, pinned in `.nvmrc`; run `nvm use`). The test dependency jsdom 31
  declares `^24.15.0` for the 24 line. Node 24.13 still installs and runs, with an `EBADENGINE` warning. The
  `fixture:record` script relies on Node 24's built-in TypeScript type stripping.
- **npm 11** (developed with npm 11.6.2). The lockfile is version 3.
- **Docker** (optional), for the containerised build and the full stack. The backend tests also use it to start a
  throwaway PostgreSQL (or a local `initdb` / `pg_ctl`, or `TEST_DATABASE_URL`).
- **Ollama** (optional), for AI explanations.

## Installation

```bash
git clone <repository-url> chess-analysis
cd chess-analysis
npm ci
```

`npm ci` installs the locked dependencies. The `postinstall` script then copies the Stockfish engine files
(`stockfish-19-lite-single.js`, `.wasm` and `Copying.txt`) from `node_modules/stockfish/bin` into `public/engine/`.
If the package is missing, the script prints a warning and skips the copy.

## Configuration (environment variables)

Copy the template if you want to override anything:

```bash
cp .env.example .env
```

All variables are public: Vite inlines them into the browser bundle. Never put secrets in them.

| Variable | Default | Purpose |
| --- | --- | --- |
| `VITE_ENGINE_FLAVOR` | `lite-single` | Stockfish build to load: `lite-single`, `lite`, `single` or `full`. Only `lite-single` is copied into `public/engine/` by default, and multi-threaded builds need cross-origin isolation. |
| `VITE_ENGINE_DEPTH` | `16` | Default search depth per position, an integer from 1 to 40. |
| `VITE_LICHESS_API_BASE` | `https://lichess.org` | Base URL of the Lichess API (username import). |
| `VITE_CHESSCOM_API_BASE` | `https://api.chess.com` | Base URL of the Chess.com public API (username import). |
| `VITE_API_BASE_URL` | `/api` | Backend base URL. Keep it same-origin (path): the Vite dev proxy and nginx forward it. |
| `VITE_OLLAMA_BASE_URL` | `http://localhost:11434` | Default Ollama URL shown in the AI settings (the Docker image bakes `/ollama`). Users can change it in the app. |

The backend and Compose variables are **not** bundled into the browser. They are listed in
[`docs/backend-api.md` §6](./docs/backend-api.md#6-configuration) and in `server/.env.example`; the Compose ones are
in the next section.

A dev-only switch sits outside `.env.example`: set `VITE_CROSS_ORIGIN_ISOLATED=true` to add the COOP and COEP headers
to `npm run dev` and `npm run preview`. It is read by `vite.config.ts`. Use it only with a multi-threaded
`VITE_ENGINE_FLAVOR`.

Invalid values fail at startup with `EnvConfigError`. The message lists the variable names, never their values.

## Full stack with Docker Compose

```bash
cp .env.example .env
# edit .env: set POSTGRES_PASSWORD to a long random value (never commit .env)
docker compose up --build
# open http://localhost:8080
```

| Service | Image | Role |
| --- | --- | --- |
| `web` | this repo's `Dockerfile` (nginx-unprivileged, port **8080**, the only published port) | SPA; proxies `/api/` to `api` and `/ollama/` to `ollama` |
| `api` | `server/Dockerfile` (Node 24, user `node`, read-only FS) | Accounts and history; applies migrations at start-up |
| `postgres` | `postgres:17-alpine`, volume `pgdata` | Database, internal network only |
| `ollama` | `ollama/ollama`, profile **`llm`**, volume `ollama` | Optional local LLM |

Compose variables (from `.env` or the shell):

| Variable | Default | Purpose |
| --- | --- | --- |
| `POSTGRES_PASSWORD` | — (**required**) | Database password; Compose refuses to start without it. |
| `APP_ORIGIN` | `http://localhost:8080` | Origin users open the app on: CORS and CSRF allowlist. Change it when deploying behind a domain. |
| `COOKIE_SECURE` | `true` | `__Host-` + `Secure` session cookie. Browsers accept it on `http://localhost`; set `false` only for plain HTTP on another host. Serve production over HTTPS. |
| `SESSION_TTL_HOURS` | `336` | Session lifetime (sliding). |
| `VITE_OLLAMA_BASE_URL` | `/ollama` | Default Ollama URL baked into the image. |
| `OLLAMA_UPSTREAM` | `ollama:11434` | Where nginx sends `/ollama/` (e.g. `host.docker.internal:11434` for an Ollama on the host). |
| `API_LOG_LEVEL` | `info` | Backend log level. |

The `web` image still works alone (`docker run -p 8080:8080 chess-analysis`): `/api` and `/ollama` then answer 502 and
the app runs anonymously, exactly like Phase 2. Backend development without Docker: see
[CONTRIBUTING.md](./CONTRIBUTING.md#backend).

## AI explanations with Ollama

The **Explain this move** panel asks a language model **running on your machine** to explain the selected move from
the engine's facts. It stays hidden until you configure it.

1. Install [Ollama](https://ollama.com) and pull a small instruct model, for example `ollama pull llama3.2:3b`
   (qwen2.5 and mistral work too).
2. Make it reachable from the page:
   - with `npm run dev` (URL `http://localhost:11434`): start Ollama with the page's origin allowed,
     `OLLAMA_ORIGINS=http://localhost:5173 ollama serve`. Without it the browser call is blocked (CORS) and the app
     says so;
   - or set the URL to `/ollama` to go through the Vite dev proxy, which needs no `OLLAMA_ORIGINS`;
   - with Docker Compose: `docker compose --profile llm up -d` then
     `docker compose exec ollama ollama pull llama3.2:3b`. The image's default URL `/ollama` reaches it through nginx.
     For an Ollama installed on the host instead, set `OLLAMA_UPSTREAM=host.docker.internal:11434`.
3. In the analysis panel, click **Set up AI explanations (Ollama)…**, then **Test connection**, pick a model and
   **Save**. The settings are kept in your browser (`localStorage`).

**Privacy caveat:** for each explanation the app sends the position (FEN), the move, the engine's best move and line,
the evaluations and the classification to the Ollama URL you configured, and nothing else (no names, no PGN
comments, no account data). With the default settings that is your own machine. If you point the URL at another
computer, that computer receives this data. Generated text can be wrong; the app labels it as such.

## Usage

Start the development server:

```bash
npm run dev
```

Open http://localhost:5173 and:

1. Pick a source in the import panel:
   - **PGN**: paste or upload a `.pgn` file. **Try a sample** loads the Opera Game.
   - **Lichess** / **Chess.com**: type a username, press **Find games**, then pick one of the recent games. The
     analysis starts immediately. Only public games are listed; your browser calls the public APIs directly, without
     cookies, referrer or any identifying header.
   - **Board**: start from the initial position or a custom FEN, then drag pieces to enter the moves. You can also
     drag a piece on the empty-state board straight away.
2. Choose a depth and press **Analyse**. The label shows the position being searched and its live depth
   (`Analysing position 9 / 117 · depth 15 / 16`). **Cancel** stops the search without keeping a partial result.
3. Step through the game with the buttons, the move list, the keyboard (← → Home End, F to flip) or by clicking the
   evaluation graph. The eval bar and the graph show White's win chance.
4. Read the badges on the board and the summary table. **Export image** downloads the summary card as a PNG.
5. **3D** switches to the 3D board on the same move; pick a camera preset, drag to orbit and scroll to zoom.
   **Options** holds the render quality, autoplay speed, HUD, **Showcase** (fullscreen + autoplay) and clip export
   (**Record clip** / **Record autoplay**, saved as MP4 when the browser supports it, otherwise WebM). ⏵⏵ autoplays
   in 2D and 3D.
6. **Retry mistakes** (under the summary) replays your Mistakes and Blunders: drag a better move, use **Hint** or
   **Show answer**, then **Next position**.
7. **Sign in** (top right, when a backend is deployed) to **Save analysis** and find it again under **History**,
   where you can also start a retry session directly.

## Scripts

All scripts are defined in `package.json`.

| Command | What it does |
| --- | --- |
| `npm install` / `npm ci` | Installs dependencies and runs `postinstall`, which copies the engine. |
| `npm run dev` | Starts the Vite dev server on port 5173. |
| `npm run build` | Type-checks with `tsc -b`, then builds the production bundle into `dist/`. |
| `npm run preview` | Serves `dist/` locally with Vite's preview server. |
| `npm run typecheck` | Runs `tsc -b --noEmit` over the app, test and Node configs. |
| `npm run lint` | Runs ESLint over the whole project, including the layer rules. |
| `npm run format` | Formats the project with Prettier (`prettier --write .`). |
| `npm run format:check` | Checks formatting without writing. |
| `npm test` | Runs all Vitest projects once. |
| `npm run test:watch` | Runs Vitest in watch mode. |
| `npm run test:coverage` | Runs the tests with a v8 coverage report for `domain/` and `application/`. |
| `npm run book:build` | Rebuilds `src/infrastructure/opening/data/book.json` from `data/openings/*.tsv`. |
| `npm run fixture:record` | Re-records `tests/fixtures/evaluations/opera-game.sf19-lite.d16.json` with the real engine in Node (options: `--pgn`, `--out`, `--depth`, `--multipv`, `--flavor`). |
| `npm run check` | The quality gate: typecheck (SPA and server), then lint, then frontend tests, then build. |
| `npm run check:all` | `check` plus the backend tests. |
| `npm run server:install` | Installs the backend dependencies (`npm --prefix server ci`). |
| `npm run server:dev` | Runs the backend with reload on port 3000 (needs `DATABASE_URL`). |
| `npm run server:typecheck` / `server:test` / `server:build` | Backend typecheck, tests (real PostgreSQL), build to `server/dist`. |
| `postinstall` | `node scripts/copy-engine.mjs`. Runs automatically after install. |

## Running tests

```bash
npm test                          # all projects
npx vitest run --project unit     # one project: unit, integration or ui
npm run test:coverage             # with coverage
```

The frontend suite has three Vitest projects (`unit`, `integration` and `ui`) and 286 tests (242 unit, 29 integration,
15 ui). The backend has 53 tests run against a real PostgreSQL (`npm run server:test`). The test layout, the helpers
and the fixtures are described in [`docs/testing.md`](./docs/testing.md).

## Docker

The `Dockerfile` builds the app in a Node 24 Alpine stage, then serves the static output with an unprivileged nginx on
port 8080. The image has a health check on `/healthz`. Under Compose the container also runs with a read-only root
filesystem and a `tmpfs` at `/tmp`.

With Docker Compose, the full stack (web, API, database): see
[Full stack with Docker Compose](#full-stack-with-docker-compose).

The front end alone, with plain Docker:

```bash
docker build -t chess-analysis .
docker run --rm -p 8080:8080 --read-only --tmpfs /tmp --tmpfs /etc/nginx/conf.d:uid=101,gid=101 chess-analysis
```

Build arguments control the baked-in configuration. Vite inlines them at build time, so changing them means rebuilding:

```bash
docker build \
  --build-arg VITE_ENGINE_FLAVOR=lite-single \
  --build-arg VITE_ENGINE_DEPTH=16 \
  --build-arg VITE_OLLAMA_BASE_URL=/ollama \
  -t chess-analysis .
```

`docker compose` reads the same variables from your shell or from a `.env` file in the project root. The nginx
configuration is a template (`docker/nginx.conf.template`) rendered at start-up from `API_UPSTREAM`,
`OLLAMA_UPSTREAM` and `NGINX_RESOLVER`.

The base images use floating tags (`node:24-alpine`, `nginxinc/nginx-unprivileged:1.29-alpine`). The Dockerfile notes
that digests should be pinned in CI. The full Compose stack was built and run on 2026-12-02 (Docker 29.8) and the
health checks pass.

## Deployment

**Free hosting (Vercel + Render + Neon):** step-by-step guide in [`docs/deployment.md`](./docs/deployment.md),
using [`vercel.json`](./vercel.json) and [`render.yaml`](./render.yaml).

The production output is a static site in `dist/`. Serve it with any static host, with these requirements:

- SPA fallback: unknown paths must return `index.html`. `docker/nginx.conf.template` does this with `try_files`.
- `.wasm` must be served as `application/wasm`, because the engine uses streaming compilation.
- Cache `assets/` aggressively, because Vite content-hashes those file names. The template also caches `engine/` for
  30 days, although the engine file names are not hashed.
- For multi-threaded Stockfish builds only, send `Cross-Origin-Opener-Policy: same-origin` and
  `Cross-Origin-Embedder-Policy: require-corp`. The template has these lines commented out, so the default image runs
  `lite-single` only. See [`docs/engine-integration.md` §7](./docs/engine-integration.md#7-cross-origin-isolation-and-deployment).

The template sets all of these except the isolation headers, adds a `/healthz` endpoint, and reverse-proxies `/api/`
and `/ollama/`. With the backend, serve the site over **HTTPS** (the session cookie is `Secure`), set `APP_ORIGIN` to
the public origin, keep PostgreSQL private, and back up the `pgdata` volume.

## API reference

The optional backend exposes a small JSON API under `/api` (health, sign-up / login / logout / me, saved games:
save, paginated list, get, delete). Full reference with error codes and examples:
[`docs/backend-api.md`](./docs/backend-api.md). The browser also calls the public Lichess and Chess.com APIs and,
when configured, the user's Ollama; those are documented by their providers.

## Architecture

The code follows Clean Architecture, in the form of ports and adapters:

```mermaid
flowchart TD
    Features["features/ React UI"] --> State["state/ Zustand store"]
    Features --> DI["di/ composition root"]
    DI --> Application["application/ use cases and ports"]
    DI --> Infrastructure["infrastructure/ adapters"]
    Infrastructure -.->|implements ports| Application
    Application --> Domain["domain/ pure rules, no React, no worker"]
    State --> Domain
    Infrastructure --> Worker[("Stockfish WASM in a Web Worker")]
    Infrastructure --> ChessJs[("chess.js PGN parsing")]
    Domain --> ChessJs
    Infrastructure -->|"/api (cookie session)"| Server[("server/: Fastify + PostgreSQL (optional)")]
    Infrastructure -->|"/api/chat stream"| Ollama[("Ollama, local LLM (optional)")]
```

- **`domain/`** holds the classification rules, Win% and accuracy, sacrifice detection (SEE) and the config. It imports
  nothing but `chess.js`.
- **`application/`** holds the use cases (import, analysis, opening detection, remote games, saved games, retry,
  explanations) and the ports they depend on.
- **`infrastructure/`** holds the adapters: the Stockfish engine, the PGN parser, the static opening book, the
  game-source clients, the backend HTTP client and the Ollama client.
- **`server/`** is a separate package with the same layering (domain, application, infrastructure, http), described
  in [`architecture.md` §15](./architecture.md#15-backend--server-phase-3).
- **`features/`** holds the UI and gets its adapters through `useContainer()`.

The ESLint configuration enforces these boundaries, and [`CONTRIBUTING.md`](./CONTRIBUTING.md#layer-dependency-rules)
lists them. The diagrams are in [`docs/architecture-diagrams.md`](./docs/architecture-diagrams.md).

## How the analysis works

1. **Import.** The PGN is parsed with chess.js into a `GameRecord`: every ply with its FEN before and after, its
   UCI move, and the legal-move count.
2. **Search.** The engine analyses each of the `N + 1` positions (start plus one per ply) at a fixed depth with
   MultiPV 2. Checkmate and stalemate positions are not searched. Searches are queued, so only one runs at a time.
3. **Normalize.** Engine scores are converted to Win% with the logistic model `100 / (1 + e^(−0.00368208·cp))`. Mate
   scores map to 100% or 0%.
4. **Classify.** For each ply, an ordered pipeline decides the category. The order is Theory, forced-mate edge cases,
   Brilliant, Critical, Best, then the Win% loss thresholds. The first rule that matches wins.
5. **Score.** Each player's accuracy is a per-move score based on the Win% loss, averaged with a weighting that gives
   more influence to plies in sharp positions. The result is rounded to one decimal.

The formulas, the exact thresholds and the interpretation decisions are documented in
[`docs/algorithms.md`](./docs/algorithms.md). The engine adapter is in [`docs/engine-integration.md`](./docs/engine-integration.md).

## Configuration constants

These are the defaults of `DEFAULT_ANALYSIS_CONFIG` in `src/domain/config/analysisConfig.ts`. Percentages are Win% points. The names in the first column match `requirements.md` §3.7 where the spec defines one.

| Parameter | Default | Role |
| --- | --- | --- |
| `MULTIPV` (`engine.multiPv`) | `2` | Lines per search. Critical detection needs the second-best move. |
| `engine.depth` | `16` | Fixed search depth per position. Set by `VITE_ENGINE_DEPTH`. |
| `engine.moveTimeMs` | `null` | Optional time cap per position. `null` means depth only. |
| `WIN_LOSS_EXCELLENT` | `2` | Win% loss below this is Excellent. |
| `WIN_LOSS_OKAY` | `5` | Loss below this is Okay. |
| `WIN_LOSS_INACCURACY` | `10` | Loss below this is Inaccuracy. |
| `WIN_LOSS_MISTAKE` | `20` | Loss below this is Mistake. Above it is Blunder. |
| `CRITICAL_SECOND_MOVE_GAP` | `15` | Minimum Win% gap between the best and second-best move for Critical. |
| `BRILLIANT_MAX_WIN_BEFORE` | `85` | No Brilliant when the position was already this winning. |
| `BRILLIANT_MIN_WIN_AFTER` | `40` | A sacrifice must leave at least this Win%. |
| `BRILLIANT_MIN_MATERIAL_LOSS` | `2` | Minimum net material loss (SEE) to count as a sacrifice. |
| `classification.criticalMaxLoss` | `1` | Largest loss for a Critical move that is not the engine's top move. |
| `classification.criticalMinWinBefore` / `criticalMaxWinBefore` | `15` / `85` | Win% band in which Critical applies. |
| `classification.brilliantMaxLoss` | `2` | Largest loss for a Brilliant move. |
| `classification.sacrificeMaxAdvantageCp` | `400` | No sacrifice once already this far ahead (centipawns). |
| `classification.missedMateBlunderBelow` | `60` | A missed mate is a Blunder when Win% after is below this. |
| `classification.missedMateStillWinningCp` | `500` | A missed mate is capped at Inaccuracy when still this far ahead. |
| `classification.allowedMateMinWinBefore` | `20` | Allowing a mate is penalised only above this Win%. |
| `classification.decidedPositionWinPercent` | `95` | Decided-position band used by the D6 property test. |
| `classification.zeroLossEpsilon` | `1e-9` | Tolerance for "no loss". |
| `accuracy.theoryMode` | `'score-100'` | Theory moves count as 100 (`'exclude'` drops them). |
| `accuracy.volatilityWindow` | `'auto'` | Volatility window in plies, or `'auto'` (`clamp(plies / 10, 2, 8)`). |
| `accuracy.minVolatilityWeight` / `maxVolatilityWeight` | `0.5` / `12` | Clamp of the per-ply volatility weight. |
| `accuracy.decimals` | `1` | Decimals of the final accuracy. |

The full list with validation rules is in [`docs/algorithms.md` §7](./docs/algorithms.md#7-configuration-reference).
Overrides are validated by `createAnalysisConfig`, which throws `InvalidConfigError` on bad values.

## Project structure

```text
chess-analysis/
├── data/openings/              lichess-org/chess-openings a–e.tsv (CC0, see SOURCE.md), source of the book
├── docker/nginx.conf.template  nginx config (SPA, /api and /ollama proxies), rendered at container start
├── docs/                       Developer documentation (algorithms, diagrams, engine, testing, backend API)
├── public/engine/              Generated: Stockfish files copied by postinstall (git-ignored)
├── scripts/
│   ├── copy-engine.mjs         Copies the engine from node_modules into public/engine/
│   ├── build-opening-book.mjs  Builds book.json from data/openings/*.tsv
│   └── record-fixture.mjs      Records the Stockfish evaluation fixture in Node
├── server/                     Optional backend (Fastify, Kysely, PostgreSQL): its own package,
│                               Dockerfile, migrations and tests
├── src/
│   ├── app/                    Entry point (main.tsx) and root component
│   ├── application/            Use cases (importPgn, analyzeGame, detectOpening, importRemoteGames,
│   │                           savedGames, retryMove, explainMove) and ports
│   ├── di/                     Composition root: createContainer, ContainerProvider, useContainer
│   ├── domain/                 Pure logic: accuracy, analysis, chess, classification, config,
│   │                           common, evaluation, game, retry
│   ├── features/               React UI: account, analysis-page, board2d, board3d, eval-bar,
│   │                           eval-graph, explanations, history, import, move-list,
│   │                           report-export, retry, summary
│   ├── infrastructure/         Adapters: engine (Stockfish worker, UCI parser), pgn (chess.js),
│   │                           opening (static book), game-sources (Lichess, Chess.com),
│   │                           backend (HTTP API client), llm (Ollama, settings storage)
│   ├── shared/                 Env config, theme tokens, formatting helpers, UI primitives
│   ├── state/                  Zustand stores (analysis, session, ui, retry, llm, broadcast)
│   └── styles/                 Tailwind entry CSS
├── tests/
│   ├── fixtures/               Opera Game PGN and recorded Stockfish evaluations
│   ├── helpers/                FakeEngine, scriptedFetch, factories, fixtures
│   └── integration/            Use-case tests with real parser and book
├── architecture.md             Architecture, decisions D1–D25, open points O1–O9, phase plan
├── requirements.md             Product specification
├── CONTRIBUTING.md             Contributor guide
├── Dockerfile, docker-compose.yml
└── vite.config.ts, tsconfig*.json, eslint.config.js, .prettierrc.json
```

## Licensing

- **Application code:** no licence has been chosen yet. The owner decides this before any public release.
- **Stockfish 19:** the engine bundled through the `stockfish` npm package is licensed under **GPL-3.0**. Its licence
  text is copied to `public/engine/Copying.txt` on install, and the app's footer links to the Stockfish sources. Serving
  the built app may carry GPL-3.0 obligations. A legal check before production is open point O3 in
  [`architecture.md`](./architecture.md) §12.

## Contributing

Read [`CONTRIBUTING.md`](./CONTRIBUTING.md) for the setup, the layer rules, the conventions and the quality gate. The
short version: run `npm ci`, make your change, then run `npm run check` before you open a pull request.

[↑ Back to top](#chess-analysis)
