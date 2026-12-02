# Contributing

Thanks for working on Chess Analysis. This guide covers the setup, the rules the code base enforces, and the steps
for a change. Read the [README](./README.md) first for what the project does.

## Contents

- [Read before you change code](#read-before-you-change-code)
- [Setup](#setup)
- [Backend](#backend)
- [Quality gate](#quality-gate)
- [Layer dependency rules](#layer-dependency-rules)
- [Conventions](#conventions)
- [Workflow](#workflow)
- [Documentation upkeep](#documentation-upkeep)
- [Licensing](#licensing)

## Read before you change code

| Document | Use it for |
| --- | --- |
| [`requirements.md`](./requirements.md) | Product behaviour: what each category means, the import flow, the 3D board. |
| [`architecture.md`](./architecture.md) | Structure and decisions: layers (§4), config (§7, §8), decisions `D1`–`D25` and open points `O1`–`O9` (§12), phase plan (§13), backend (§15), Ollama (§16). |
| [`docs/algorithms.md`](./docs/algorithms.md) | The formulas and the rule order as implemented. |
| [`docs/architecture-diagrams.md`](./docs/architecture-diagrams.md) | Diagrams of the layers, the data flow and the store. |
| [`docs/engine-integration.md`](./docs/engine-integration.md) | The Stockfish adapter, UCI parsing and the test doubles. |
| [`docs/testing.md`](./docs/testing.md) | Test projects, helpers, fixtures and how to add tests (frontend and backend). |
| [`docs/backend-api.md`](./docs/backend-api.md) | The `/api` routes, payloads, error codes and backend configuration. |

The specification files are the source of truth for behaviour. When the code and the spec disagree, record the
decision in `architecture.md` §12 (a new `Dn` entry) in the same change, and reference that ID in the code. Do not
change a threshold without updating the configuration table in `docs/algorithms.md` §7.

## Setup

Prerequisites: Node.js 24.15 or newer (`engines: ">=24.15"`; `.nvmrc` pins 24.15, so run `nvm use`) and npm 11. Node 24.13 installs with an `EBADENGINE` warning, because jsdom
declares `^24.15.0`. See the [README](./README.md#prerequisites) for details.

```bash
npm ci
```

`postinstall` copies the Stockfish engine into `public/engine/`. That directory is generated and git-ignored. Do not
commit it.

Start the dev server with `npm run dev`. Multi-threaded engine flavors need `VITE_CROSS_ORIGIN_ISOLATED=true`, see
[engine-integration.md §7](./docs/engine-integration.md#7-cross-origin-isolation-and-deployment).

## Backend

The backend in `server/` is a separate npm package (its own `package.json`, lockfile, `tsconfig.json` and Vitest
config). The SPA works without it, so frontend-only work never needs it.

```bash
npm run server:install                         # npm --prefix server ci
# A PostgreSQL to develop against, for example:
docker run -d --name chess-pg -e POSTGRES_USER=chess -e POSTGRES_DB=chess \
  -e POSTGRES_PASSWORD=<choose-one> -p 5432:5432 postgres:17-alpine
export DATABASE_URL=postgres://chess:<choose-one>@localhost:5432/chess
export RUN_MIGRATIONS=true COOKIE_SECURE=false
npm run server:dev                             # http://localhost:3000, reloads on change
npm run dev                                    # Vite proxies /api to it (API_PROXY_TARGET to change)
```

- Configuration: `server/.env.example` and [`docs/backend-api.md` §6](./docs/backend-api.md#6-configuration). The
  server reads the process environment only; never commit a real `.env` or a real password.
- Migrations live in `server/src/infrastructure/db/migrations/` and are registered in the static map in
  `database.ts`. **Never edit a migration that has shipped**: add a new file (`YYYY_MM_DD_NNN_name.ts`) and register
  it. `npm --prefix server run migrate` applies pending ones.
- Tests: `npm run server:test`. They need a PostgreSQL and find one by themselves (see
  [`docs/testing.md` §8](./docs/testing.md#8-backend-tests)); set `TEST_DATABASE_URL` to reuse your own disposable
  database. Every new route needs an `app.inject()` test, including its auth and error cases.
- Imports use explicit `.ts` extensions (`rewriteRelativeImportExtensions`) and only erasable TypeScript syntax
  (no enums, no parameter properties).
- Security-sensitive code (`http/plugins/csrf.ts`, `session.ts`, `AuthService`, the CORS/helmet setup in `app.ts`)
  is documented in `architecture.md` §15.4–§15.5. Change it only together with that section and the
  `security.test.ts` suite.

## Quality gate

```bash
npm run check
```

`check` runs four steps in order and stops at the first failure:

1. `npm run typecheck`: `tsc -b --noEmit` over the app, test and Node configs, then `npm run server:typecheck`.
2. `npm run lint`: ESLint with `strictTypeChecked` rules and the layer rules below.
3. `npm test`: Vitest, all three projects.
4. `npm run build`: `tsc -b`, then `vite build`.

Every change must pass `npm run check` before review. At the time of writing it passes with 286 frontend tests.
Changes that touch `server/` (or the API contract the frontend relies on) must also pass `npm run check:all`, which
adds the 53 backend tests.

Prettier is not part of `check`. Run `npm run format` (it writes files) or `npm run format:check` before you commit. Markdown
files, `requirements.md` and the generated opening book are excluded in `.prettierignore`. Keep it that way: the docs
use their own layout.

## Layer dependency rules

The code is split into layers (`architecture.md` §4). The rules below are enforced by `eslint.config.js` with
`no-restricted-imports`. A violation fails `npm run lint`.

| Layer | May import | Must not import |
| --- | --- | --- |
| `src/domain/` | Other `domain/` modules, `chess.js` | `application`, `infrastructure`, `features`, `state`, `di`, `shared`, `app`, and the libraries `react`, `react-dom`, `three`, `@react-three/*`, `zustand`, `recharts`, `react-chessboard`, `stockfish` |
| `src/application/` | `domain/`, its own `ports/` and `use-cases/` | `infrastructure`, `features`, `state`, `di`, `app`, and the UI and runtime libraries listed above |
| `src/infrastructure/` | `application/` (ports), `domain/`, `shared/` | `features`, `state`, `di`, `app` |
| `src/features/` | `domain/`, `state/`, `di/` (through `useContainer()`), `shared/` | `infrastructure` |
| any `src/` file | — | `server/` |
| `server/src/domain/` | Other server `domain/` modules | server `application`, `infrastructure`, `http`, `config`, `composition.ts`, `main.ts`; `fastify`, `@fastify/*`, `kysely`, `pg`, `@node-rs/*`, `zod`; the frontend (`@/…`, `src/`) |
| `server/src/application/` | server `domain/`, its own ports | server `infrastructure`, `http`, `composition.ts`, `main.ts`; `fastify`, `@fastify/*`, `kysely`, `pg`, `@node-rs/*`; the frontend |
| `server/src/infrastructure/` | server `domain/`, `application/` (ports), database and crypto libraries | server `http`; the frontend |
| `server/src/http/` | server `domain/`, `application/`, Fastify plugins, `zod` | the frontend (wiring of concrete adapters happens in `composition.ts`) |

Server files also get Node globals instead of browser globals. Layers without a dedicated rule (`src/di/`,
`src/state/`, `src/shared/`, `src/app/`, `server/src/composition.ts`, `server/src/main.ts`) are composition and UI
support. They are
bound by the review, not the linter. `di/container.ts` is the only frontend file that names concrete adapters; `server/src/composition.ts` plays the same
role for the backend.

Why these rules exist:

- **The domain stays pure.** The classification and accuracy pipeline must be deterministic and testable without a
  browser, a worker or React. Rules receive their configuration as arguments and never import
  `DEFAULT_ANALYSIS_CONFIG` themselves.
- **Features get adapters through the container.** To get an adapter, a feature calls `useContainer()`. Adapters are
  not imported directly, so tests can swap them with a `ContainerProvider`.

Two conventions are not enforced by the linter, but the code depends on them:

- **Keep the `src/domain/common/` name.** Several domain modules import it by relative path (`../common/math`,
  `../common/errors`), and `src/domain/index.ts` re-exports it. Renaming it means updating those imports and the
  documentation together. Do it only in a dedicated change.
- **Do not add manual chunks for three.js.** `features/analysis-page/AnalysisPage.tsx` loads `Board3D` through
  `React.lazy()`, which keeps three.js out of the initial bundle. A `build.rollupOptions.output.manualChunks` group would
  pull shared dependencies, such as React, into the 3D chunk and force it to preload. The reasoning is recorded in the
  `build` section of `vite.config.ts`. The same goes for the 3D post-processing stack: `Board3D` loads `SceneEffects`
  with `React.lazy()`, which gives it its own chunk without any manual chunk configuration.

## Conventions

These follow the existing code. Match the surrounding files when in doubt.

**TypeScript.** The app config (`tsconfig.app.json`) sets `strict`, `noUncheckedIndexedAccess`,
`exactOptionalPropertyTypes`, `noPropertyAccessFromIndexSignature`, `verbatimModuleSyntax` and `erasableSyntaxOnly`.
Do not weaken them. Type-only imports must use `import type` (the `consistent-type-imports` rule is an error).

**Imports.** Use the `@/` alias for `src/` and `@tests/` for `tests/`. Do not use deep relative paths across layers.

**Domain code.** Functions are pure, with inputs passed explicitly. Constants that tune behaviour live in
`AnalysisConfig`, not in the rules. Errors are subclasses of `DomainError` with a stable `code`
(`src/domain/common/errors.ts`).

**Use cases.** Each use case is a factory that takes its dependencies and returns a function
(`createAnalyzeGame({ engine, openingBook })`). Use cases do not touch UI state.

**Ports and adapters.** A port is an interface in `application/ports/`. Its adapter is named after the technology it
uses (`StockfishWorkerEngine`, `ChessJsPgnParser`, `StaticOpeningBook`).

**React.** `react-refresh/only-export-components` is a warning. Keep component modules exporting components (constant
exports are allowed). Put hooks in their own files when they are shared. Stores use Zustand, with a stable `actions`
object.

**Logging.** `no-console` allows `console.warn` and `console.error` only.

**Comments and specs.** Reference the spec section (`§3.3`) or decision (`D4`) that a rule implements. Keep the
reference accurate when you change the rule. Write new doc comments in English. The public domain and application APIs
have TSDoc.

**Unfinished work.** Mark stubs with `TODO(phase N)` and state the phase. Phase 2 stubs throw
`NotImplementedError` (`src/domain/common/errors.ts`).

**Tests.** Co-locate unit tests (`foo.test.ts`). Each spec rule needs a test, and no unit test starts a real engine.
Full details are in [docs/testing.md](./docs/testing.md).

## Workflow

1. Create a feature branch.
2. Install with `npm ci`, and start with `npm run dev` or `npm run test:watch` as needed.
3. Write the test for the behaviour first where you can. For a rule, add it to the matching `Step N` block of
   `pipeline.test.ts`. For the engine, add a case to `StockfishWorkerEngine.test.ts`.
4. Implement the change inside the layer rules above.
5. Run `npm run format`, then `npm run check`.
6. Update the documentation in the same change (see the next section).
7. Open a pull request. Explain the behaviour change and reference any decision (`Dn`) or open point (`On`) it touches.

Do not commit `.env` files, `dist/`, `coverage/`, `node_modules/`, `public/engine/`, `server/dist/` or
`server/node_modules/`. `.env.example` and `server/.env.example` are the templates; they must only ever contain
placeholders.

## Documentation upkeep

| If you change | Also update |
| --- | --- |
| A threshold, a default or a config field | `docs/algorithms.md` §7, `README.md` (configuration constants) |
| The classification rule order or a rule's conditions | `docs/algorithms.md` §4, the diagram in §4.2, and the spec reference in `architecture.md` §12 when a decision changes |
| The engine adapter, UCI handling or flavors | `docs/engine-integration.md`, and the flavor notes in `README.md` |
| A layer, a directory or a dependency edge | `docs/architecture-diagrams.md` §1 and §2, and the layer table in this file |
| A public domain or application API | Its TSDoc comment (that is what the reader sees in the editor) |
| The test layout, helpers or fixtures | `docs/testing.md` |
| An environment variable or the Docker setup | `README.md` and `.env.example` (frontend / Compose), `server/.env.example` and `docs/backend-api.md` §6 (backend) |
| A backend route, payload or error code | `docs/backend-api.md`, `architecture.md` §15.6, and the frontend adapter in `src/infrastructure/backend/` |
| Auth, cookies, CSRF, CORS or rate limits | `architecture.md` §15.4–§15.5 |
| The Ollama integration or the prompt | `architecture.md` §16 and the README "AI explanations" section (keep the privacy caveat accurate) |

## Licensing

No licence has been chosen yet for the application code. The owner decides that (see the README). The bundled
Stockfish engine is GPL-3.0. Its licence text ships in `public/engine/Copying.txt`, and the UI links to the Stockfish
sources. Keep that attribution when you touch the footer or the engine files.

[↑ Back to top](#contributing)
