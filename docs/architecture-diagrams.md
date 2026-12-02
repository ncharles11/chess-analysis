# Architecture diagrams

Visual reference for the implementation (Phases 1–3; sections 9–11 cover the Phase 3 additions). All diagrams are Mermaid and render on GitHub and in most
Markdown viewers. The prose architecture, decisions and roadmap are in [`architecture.md`](../architecture.md);
the algorithms are in [`algorithms.md`](./algorithms.md); the engine adapter is in
[`engine-integration.md`](./engine-integration.md).

## Contents

1. [Layers and components](#1-layers-and-components)
2. [Allowed dependencies](#2-allowed-dependencies)
3. [Data flow: import to display](#3-data-flow-import-to-display)
4. [Sequence: analysing one game (N + 1 searches)](#4-sequence-analysing-one-game-n--1-searches)
5. [Sequence: engine boot and one search](#5-sequence-engine-boot-and-one-search)
6. [Store and state](#6-store-and-state)
7. [Data model](#7-data-model)
8. [Deployment topology](#8-deployment-topology)
9. [Phase 3 components](#9-phase-3-components)
10. [Sequences: session, save and reopen](#10-sequences-session-save-and-reopen)
11. [Sequences: explanation stream and clip export](#11-sequences-explanation-stream-and-clip-export)

---

## 1. Layers and components

Each box is a directory under `src/`. Arrows point in the direction of the dependency, so `A --> B` means "A uses B".
The ESLint layer rules (see [CONTRIBUTING.md](../CONTRIBUTING.md#layer-dependency-rules)) enforce these edges.

```mermaid
flowchart TD
    subgraph AppLayer["app/ entry"]
        Main["main.tsx: builds the container once, mounts ErrorBoundary"]
    end

    subgraph FeaturesLayer["features/ React UI"]
        Page["analysis-page: AnalysisPage, useRunAnalysis, MoveInsight, keyboard hook"]
        Board2D["board2d: Board2D"]
        Board3D["board3d: Board3D (lazy, r3f, animated pieces, camera presets)"]
        EvalBar["eval-bar: EvalBar"]
        MoveList["move-list: MoveList"]
        Summary["summary: SummaryTable"]
        Import["import: ImportPanel, PgnImportForm, RemoteGamesImport, PositionSetupForm"]
        Graph["eval-graph: EvalGraph (lazy, Recharts)"]
        Report["report-export: PNG summary card"]
    end

    subgraph StateLayer["state/ Zustand"]
        Store["analysisStore: game, analysis, status, cursor, opening, view settings"]
        Selectors["selectors: current FEN, last ply, current evaluation"]
    end

    subgraph DILayer["di/ composition root"]
        Container["createContainer: wires adapters into use cases"]
    end

    subgraph ApplicationLayer["application/ use cases and ports"]
        UCImport["importPgn use case"]
        UCAnalyze["analyzeGame use case"]
        UCOpening["detectOpening use case"]
        UCRemote["listRecentGames, importRemoteGame use cases"]
        Ports["ports: EngineAnalyzer, OpeningBook, PgnParser, GameSource"]
    end

    subgraph InfraLayer["infrastructure/ adapters"]
        Engine["engine: StockfishWorkerEngine, uciParser, searchCollector, UciTransport"]
        BookAdapter["opening: StaticOpeningBook over book.json"]
        PgnAdapter["pgn: ChessJsPgnParser"]
        Remote["game-sources: Lichess and Chess.com over fetch"]
    end

    subgraph DomainLayer["domain/ pure logic, no React, no workers"]
        DomEval["evaluation: EngineScore, Win%, normalization"]
        DomChess["chess: SEE, material, position helpers"]
        DomClass["classification: rules, pipeline, sacrifice"]
        DomAcc["accuracy: per-move and game accuracy"]
        DomAnalysis["analysis: buildClassificationInputs, summary"]
        DomConfig["config: AnalysisConfig, validation"]
        DomGame["game: GameRecord, PlyRecord"]
    end

    subgraph SharedLayer["shared/"]
        Env["config/env: VITE_ variables"]
        Ui["ui, theme, lib: badges, palette, formatEval"]
    end

    Worker[("Stockfish WASM in a Web Worker")]
    ChessJs[("chess.js")]

    Main --> Container
    Main --> Page
    Page --> Board2D
    Page --> Board3D
    Page --> EvalBar
    Page --> MoveList
    Page --> Summary
    Page --> Import
    Page --> Store
    Page --> Container
    Board2D --> Selectors
    Board3D --> Selectors
    EvalBar --> Selectors
    MoveList --> Store
    Summary --> DomClass
    Import --> Container
    Import --> Store
    Graph -.-> Store
    Selectors --> Store
    Store --> DomGame
    Store --> DomAnalysis

    Container --> UCImport
    Container --> UCAnalyze
    Container --> Engine
    Container --> BookAdapter
    Container --> PgnAdapter
    Container --> Remote
    Container --> Env

    UCImport --> Ports
    UCAnalyze --> Ports
    Engine -.->|implements EngineAnalyzer| Ports
    BookAdapter -.->|implements OpeningBook| Ports
    PgnAdapter -.->|implements PgnParser| Ports
    Remote -.->|implements GameSource| Ports

    UCAnalyze --> DomAnalysis
    UCAnalyze --> DomClass
    UCAnalyze --> DomAcc
    UCAnalyze --> DomEval
    UCImport --> DomGame
    Ports --> DomGame
    DomAnalysis --> DomClass
    DomClass --> DomChess
    DomClass --> DomEval
    DomClass --> DomConfig
    DomAcc --> DomConfig
    DomEval --> DomChess
    DomChess --> ChessJs
    DomGame --> DomChess
    Engine --> Worker
    PgnAdapter --> ChessJs
    Engine --> Env
```

Notes:

- The dashed arrows from adapters to ports mean "implements". Adapters are injected through the container, and
  features never import infrastructure directly.
- `Board3D` is loaded with `React.lazy`, so three.js stays out of the initial bundle.
- The domain imports only `chess.js`. Everything else it needs is passed in as data.

## 2. Allowed dependencies

The same rules as ESLint, shown as a matrix. A row may import a column when the cell is `yes`.

```mermaid
flowchart LR
    subgraph Allowed["Allowed imports (row imports column)"]
        direction TB
        F["features"] -->|yes| S["state, di, shared, domain"]
        St["state"] -->|yes| D1["domain"]
        Di["di"] -->|yes| A1["application, infrastructure, shared"]
        A["application"] -->|yes| D2["domain and its own ports"]
        I["infrastructure"] -->|yes| A2["application ports, domain, shared"]
        D["domain"] -->|yes| C["chess.js only"]
    end

    subgraph Forbidden["Forbidden (ESLint error)"]
        D3["domain"] -.->|no| X1["application, infrastructure, features, state, di, shared, app"]
        D4["domain, application"] -.->|no| X2["react, three, zustand, recharts, react-chessboard, stockfish"]
        A3["application"] -.->|no| X3["infrastructure, features, state, di, app"]
        I2["infrastructure"] -.->|no| X4["features, state, di, app"]
        F2["features"] -.->|no| X5["infrastructure (use useContainer instead)"]
        SRC["src/ (any)"] -.->|no| X6["server/"]
        SV["server/src/domain, application"] -.->|no| X7["fastify, kysely, pg, argon2, server http / infrastructure, src/"]
    end
```

## 3. Data flow: import to display

From pasted PGN to the rendered board. The store is the single hand-off point between the use cases and the UI.

```mermaid
flowchart LR
    Input["PGN text: paste, upload or sample"] --> Form["PgnImportForm"]
    Form --> ImportUC["importPgn use case"]
    ImportUC --> Parser["ChessJsPgnParser: split, then parse"]
    Parser --> GameRec[("GameRecord in store.game")]

    GameRec --> Run["useRunAnalysis.run"]
    Run --> AnalyzeUC["analyzeGame use case"]
    AnalyzeUC --> EngineAdapter["StockfishWorkerEngine.analyzePosition, N + 1 times"]
    EngineAdapter --> Worker["Stockfish worker: UCI over postMessage"]
    Worker --> EngineAdapter
    EngineAdapter --> Evals[("PositionEvaluation list")]

    Evals --> Inputs["buildClassificationInputs"]
    Inputs --> Rules["classifyMove for each ply"]
    Rules --> PlyAn["PlyAnalysis with per-move accuracy"]
    Evals --> Curve["whiteWinCurve"]
    PlyAn --> Accuracy["gameAccuracy, volatility weighted"]
    Curve --> Accuracy
    PlyAn --> Counts["countClassifications per colour"]

    Accuracy --> Result[("GameAnalysis in store.analysis")]
    Counts --> Result
    Result --> Selectors["selectors: current FEN, last ply, evaluation"]
    GameRec --> Selectors

    Selectors --> Board2D["Board2D: position, badge, arrow"]
    Selectors --> Bar["EvalBar: White Win%"]
    Selectors --> Insight["MoveInsight"]
    Result --> Table["SummaryTable"]
    Result --> List["MoveList"]
    Cursor["store.cursor: shared by 2D and 3D"] --> Selectors
```

## 4. Sequence: analysing one game (N + 1 searches)

A game with `N` plies needs `N + 1` engine searches: one for each position from the start to the end. Terminal
positions (checkmate or stalemate) are skipped. The use case runs the searches sequentially, because the engine
serves one search at a time.

```mermaid
sequenceDiagram
    actor User
    participant UI as AnalysisPage and useRunAnalysis
    participant Store as analysisStore
    participant UC as analyzeGame use case
    participant Eng as StockfishWorkerEngine
    participant SF as Stockfish worker
    participant Book as StaticOpeningBook
    participant Dom as domain pure functions

    User->>UI: press Analyse
    UI->>Store: analysisStarted with plies + 1
    UI->>UC: analyzeGame with game, config, signal, onProgress
    UC->>UC: gamePositions gives N + 1 FENs
    UC-->>UI: onProgress done 0 of N + 1

    loop each FEN i from 0 to N
        alt checkmate or stalemate
            UC->>UC: terminalEvaluation with no lines, no search
        else needs a search
            UC->>Eng: analyzePosition fen_i, engine settings, signal
            Eng->>SF: setoption name MultiPV value 2
            Eng->>SF: position fen fen_i
            Eng->>SF: go depth 16
            loop info lines until the search ends
                SF-->>Eng: info depth d multipv k score cp or mate pv
            end
            SF-->>Eng: bestmove
            Eng-->>UC: PositionEvaluation with the deepest complete MultiPV set
        end
        UC-->>UI: onProgress done i + 1
        UI->>Store: analysisProgressed
    end

    UC->>Book: isBookPosition for each fenAfter
    UC->>Dom: buildClassificationInputs with evaluations and book flags
    loop each ply
        UC->>Dom: classifyMove with the ordered rule pipeline
        UC->>Dom: moveAccuracy from deltaWin, null for excluded Theory
    end
    UC->>Dom: whiteWinPercent per position, giving whiteWinCurve
    UC->>Dom: gameAccuracy with plies, curve and accuracy settings
    UC-->>UI: GameAnalysis
    UI->>Store: analysisSucceeded with analysis
    Store-->>UI: re-render board, eval bar, table
```

Points to note:

- If the signal aborts, the engine sends `stop`, waits for `bestmove`, and rejects with an `AbortError`. The use
  case checks the signal before each position, so no further search starts.
- The use case does not pass its progress callback to the engine. Partial per-depth updates are supported by the
  adapter (`EngineProgress`), but they are not wired through `analyzeGame` in Phase 1.

## 5. Sequence: engine boot and one search

The first `analyzePosition` call boots the worker. Later calls reuse it. Calls are queued, so only one search runs
at a time.

```mermaid
sequenceDiagram
    participant Caller as analyzeGame or a test
    participant Eng as StockfishWorkerEngine
    participant T as UciTransport
    participant SF as Stockfish worker

    Caller->>Eng: analyzePosition fen, settings, options
    Eng->>Eng: terminalState fen
    alt terminal position
        Eng-->>Caller: evaluation with terminal set and no lines
    else searchable position
        Eng->>Eng: append to the queue, wait for the previous search
        Eng->>Eng: init on first use, flavor lite-single when not cross-origin isolated
        Eng->>T: createTransport at /engine/stockfish-19 flavor .js
        T->>SF: uci
        SF-->>T: id name ..., uciok
        T->>SF: isready
        SF-->>T: readyok
        Note over Eng,SF: boot fails after 30 s, or on a worker error, and init can be retried
        Eng->>T: setoption name MultiPV value N
        Eng->>T: position fen fen
        Eng->>T: go depth D
        loop info lines
            SF-->>T: info depth d multipv k score ... pv ...
            T-->>Eng: line
            Eng->>Eng: keep the deepest complete MultiPV set
        end
        alt signal aborts
            Eng->>T: stop
            SF-->>T: bestmove
            Eng-->>Caller: reject with AbortError
        else search ends normally
            SF-->>T: bestmove
            Eng-->>Caller: resolve with lines sorted by rank
        end
    end
```

## 6. Store and state

### 6.1 Analysis status

`analysisStore` (`src/state/analysisStore.ts`) drives the analysis lifecycle.

```mermaid
stateDiagram-v2
    [*] --> idle
    idle --> idle: loadGame or clearGame
    idle --> analyzing: analysisStarted
    analyzing --> analyzing: analysisProgressed
    analyzing --> done: analysisSucceeded
    analyzing --> error: analysisFailed
    analyzing --> idle: analysisCancelled
    done --> analyzing: analysisStarted, re-analyse
    done --> idle: loadGame or clearGame
    error --> analyzing: analysisStarted, retry
    error --> idle: loadGame or clearGame
```

`analysisStarted` clears any previous `analysis` and `error`. `analysisCancelled` only has an effect when the status is
`analyzing`. A superseded run never writes its result: `useRunAnalysis` checks that its controller is still current.

### 6.2 Store slices and consumers

```mermaid
flowchart LR
    subgraph Store["useAnalysisStore"]
        direction TB
        Game["game: GameRecord or null"]
        Analysis["analysis: GameAnalysis or null"]
        Status["status: idle, analyzing, done, error"]
        Progress["progress: done and total, or null"]
        Err["error: message or null"]
        Cursor["cursor: 0 to N, shared by 2D and 3D"]
        Orient["orientation: white or black"]
        View["viewMode: 2d or 3d"]
        Arrow["showBestMoveArrow"]
        Actions["actions: stable object, never changes"]
    end

    Game --> SelFen["selectCurrentFen"]
    Cursor --> SelFen
    Cursor --> SelLast["selectLastPly and selectLastPlyAnalysis"]
    Analysis --> SelLast
    Analysis --> SelWhite["selectCurrentWhiteWin, default 50"]
    Analysis --> SelEval["selectCurrentEvaluation"]

    SelFen --> Board2D["Board2D and Board3D"]
    SelWhite --> EvalBar["EvalBar"]
    SelLast --> MoveInsight["MoveInsight"]
    Status --> Page["AnalysisPage controls"]
    Progress --> Page
    Err --> Page
    Analysis --> Summary["SummaryTable and MoveList"]
    Orient --> Board2D
    View --> Page
    Arrow --> Board2D
    Actions --> Page
```

The store holds only UI-level state and the results of the use cases. Use cases never touch the store, so the domain
and application code stay testable without React.

## 7. Data model

Immutable records from the domain, and the results the UI consumes.

```mermaid
classDiagram
    class GameRecord {
        id
        source
        headers
        white
        black
        result
        initialFen
        plies
    }
    class PlyRecord {
        index
        moveNumber
        color
        san
        uci
        fenBefore
        fenAfter
        legalMovesCount
        clockMs
    }
    class PositionEvaluation {
        fen
        depth
        lines
        terminal
    }
    class EngineLine {
        rank
        move
        score
        pv
        depth
    }
    class ClassificationInput {
        ply
        color
        movePlayed
        best1
        best2
        evalAfter
        isBookMove
        allPreviousInBook
    }
    class ClassifiedMove {
        classification
        reason
        metrics
        decidedBy
    }
    class PlyAnalysis {
        ply
        input
        result
        accuracy
        bestMoveSan
    }
    class GameAnalysis {
        gameId
        config
        positions
        plies
        whiteWinCurve
        accuracy
        summary
    }

    GameRecord "1" *-- "many" PlyRecord : plies
    PositionEvaluation "1" *-- "0..*" EngineLine : lines
    GameAnalysis "1" *-- "N + 1" PositionEvaluation : positions
    GameAnalysis "1" *-- "N" PlyAnalysis : plies
    PlyAnalysis --> PlyRecord : ply
    PlyAnalysis --> ClassificationInput : input
    PlyAnalysis --> ClassifiedMove : result
    ClassificationInput --> EngineLine : best1 and best2 derived from
```

`classification` takes one of nine values, in display order: `brilliant`, `critical`, `best`, `excellent`, `okay`,
`inaccuracy`, `mistake`, `blunder`, `theory`.

## 8. Deployment topology

The analysis always runs in the browser. Phases 1–2 need only static files; Phase 3 adds an **optional** API and
database behind the same nginx, and an optional local LLM.

```mermaid
flowchart LR
    subgraph ClientMachine["User's machine"]
        SPA["React SPA: pages, stores, domain and adapters"]
        WorkerJS["Stockfish Web Worker: stockfish-19-lite-single.js and .wasm"]
        SPA -->|spawns| WorkerJS
        OllamaLocal[("Ollama on the host (optional)<br/>http://localhost:11434")]
    end

    subgraph Compose["docker compose (default network)"]
        subgraph Web["web: nginx-unprivileged :8080 (only published port), read-only FS"]
            Nginx["nginx: SPA fallback, /healthz, cache headers"]
            Static["/usr/share/nginx/html: index.html, assets, engine"]
            Nginx --> Static
        end
        API["api: Fastify :3000<br/>user node, read-only FS"]
        PG[("postgres:17<br/>volume pgdata")]
        OLL[("ollama (profile llm)<br/>volume ollama")]
        Nginx -->|"/api/* (session cookie only)"| API
        Nginx -->|"/ollama/* (Origin and Cookie stripped, unbuffered)"| OLL
        API --> PG
    end

    SPA -->|GET static files| Nginx
    WorkerJS -->|GET /engine/ files| Nginx
    SPA -->|"fetch /api (same origin, cookie)"| Nginx
    SPA -->|"fetch /ollama or http://localhost:11434 (OLLAMA_ORIGINS)"| OllamaLocal

    subgraph PublicApis["Public game APIs (CORS, no credentials)"]
        Lichess["lichess.org public API"]
        ChessCom["api.chess.com public API"]
    end
    SPA -->|GET recent games, NDJSON| Lichess
    SPA -->|GET archives, JSON| ChessCom
```

- Without `api` (the web image alone, or any static host), `/api` answers 502 or the SPA's HTML: the SPA marks the
  backend `unavailable` and hides accounts. Without Ollama, `/ollama` answers 502 and explanations stay hidden.
- Secrets: only `POSTGRES_PASSWORD`, from the environment (`.env`, never committed). The browser never holds a
  credential other than the httpOnly session cookie, and there is no AI provider key at all.
- The game APIs and Ollama are called with `credentials: 'omit'` and `referrerPolicy: 'no-referrer'`. Any static host
  works for the SPA, provided it serves `.wasm` as `application/wasm`. Multi-threaded engine flavors also need the
  cross-origin isolation headers (see
  [engine-integration.md](./engine-integration.md#7-cross-origin-isolation-and-deployment)).

## 9. Phase 3 components

Frontend additions (each feature reaches its adapter through `useContainer()`), and the backend layers. Arrows mean
"uses".

```mermaid
flowchart TB
    subgraph Features["features/ (P3)"]
        ACC["account: AuthDialog, AccountMenu, useSessionBootstrap"]
        HIS["history: HistoryPage, SaveAnalysisButton, useOpenSavedGame"]
        RET["retry: RetryBoard, RetryPanel, RetryLauncher"]
        EXP["explanations: ExplainMove, LlmSettingsDialog"]
        B3D["board3d: scene, HUD, CameraDirector, recorder"]
    end
    subgraph Stores["state/"]
        SS["sessionStore"]; UI["uiStore"]; RS["retryStore"]; LS["llmStore"]; BS["broadcastStore"]
    end
    subgraph App["application/"]
        P1{{"AccountApi"}}; P2{{"GameHistoryRepository"}}; P3{{"ExplanationProvider + LlmSettingsStore"}}
        U1["savedGames: buildSaveRequest, restoreSavedGame"]
        U2["retryMove: createEvaluateRetryAttempt"]
        U3["explainMove: buildMoveFacts, buildExplanationPrompt"]
    end
    subgraph Dom["domain/"]
        DR["retry: selectRetryItems, judgeRetryAttempt"]
        DP["game/toPgn"]; DC["classification pipeline (§3.3)"]
    end
    subgraph Infra["infrastructure/"]
        A1["backend: ApiClient, HttpAccountApi, HttpGameHistoryRepository"]
        A2["llm: OllamaExplanationProvider, LocalStorageLlmSettingsStore"]
        ENG["engine: StockfishWorkerEngine (shared)"]
    end
    ACC --> SS & P1
    HIS --> P2 & U1
    RET --> RS & U2
    EXP --> LS & P3 & U3
    B3D --> BS
    U1 --> DP
    U2 --> DR --> DC
    U2 -. "EngineAnalyzer" .-> ENG
    A1 -. implements .-> P1 & P2
    A2 -. implements .-> P3
```

```mermaid
flowchart LR
    subgraph Server["server/src"]
        MAIN["main.ts / migrate.ts"] --> COMP["composition.ts"]
        COMP --> HTTP["http/: app, routes, schemas, csrf, session, errors"]
        COMP --> INF["infrastructure/: Pg*Repository, Argon2PasswordHasher, db + migrations"]
        HTTP --> APPL["application/: AuthService, GameHistoryService, ports"]
        INF -. implements ports .-> APPL
        APPL --> DOM["domain/: types, AppError"]
        INF --> DOM
    end
    INF --> PGDB[("PostgreSQL")]
```

ESLint enforces these edges as well (server domain/application cannot import Fastify, Kysely, pg or argon2; the two
packages cannot import each other).

## 10. Sequences: session, save and reopen

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser (SPA)
    participant N as nginx (web)
    participant A as API (Fastify)
    participant D as PostgreSQL
    B->>N: GET /api/auth/me (cookie if any)
    N->>A: forwards only the session cookie
    A->>D: session by SHA-256(token), not expired
    alt valid
        A-->>B: 200 {user} (+ renewed cookie past half-life)
    else none / expired
        A-->>B: 401 → status "anonymous"
    end
    Note over B,N: 502 / HTML instead of JSON → status "unavailable", account UI hidden
    B->>N: POST /api/auth/login {email, password} (Origin: app origin)
    N->>A: rate limit (10/min/IP), CSRF origin check, zod
    A->>D: user by e-mail, argon2id verify, INSERT session(hash)
    A-->>B: 200 {user} + Set-Cookie __Host-chess_session (HttpOnly, Secure, SameSite=Strict)
    B->>N: POST /api/games {schemaVersion, pgn, metadata, game, analysis} ≤ 8 MiB
    A->>D: quota check, INSERT analyzed_games (jsonb)
    A-->>B: 201 {game: summary} → "Saved to history"
    B->>N: GET /api/games?limit=20[&cursor]
    A-->>B: {items, nextCursor, total} (keyset on created_at, id)
    B->>N: GET /api/games/:id
    A-->>B: {game: summary + pgn + game + analysis}
    Note over B: restoreSavedGame() validates, loadAnalyzedGame(): board + analysis, no engine run
```

## 11. Sequences: explanation stream and clip export

```mermaid
sequenceDiagram
    autonumber
    participant U as User
    participant X as ExplainMove
    participant UC as explainMove use case
    participant O as OllamaExplanationProvider
    participant L as Ollama
    U->>X: Explain this move
    X->>UC: (connection, ply, positionBefore)
    UC->>UC: buildMoveFacts → buildExplanationPrompt (engine facts only)
    UC->>O: explain(prompt, {onText, signal})
    O->>L: POST /api/chat {model, stream: true, messages, options}
    loop NDJSON lines
        L-->>O: {"message":{"content":"…"},"done":false}
        O-->>X: onText(fragment) → text grows
    end
    L-->>O: {"done":true}
    Note over X,O: Stop / cursor change → abort (partial text kept). Network or CORS failure → "unreachable" with the OLLAMA_ORIGINS hint. 404 → model-not-found.
```

```mermaid
sequenceDiagram
    autonumber
    participant U as User
    participant T as BroadcastToolbar
    participant R as useClipRecorder
    participant G as WebGL canvas (preserveDrawingBuffer)
    participant C as 2D compositing canvas
    participant M as MediaRecorder
    U->>T: Record autoplay
    T->>R: start() after goToStart()
    R->>M: new MediaRecorder(C.captureStream(30), mp4 avc1 | webm vp9/vp8)
    loop every animation frame
        R->>C: drawImage(G) + paintBroadcastOverlay(HUD model)
    end
    Note over T: autoplay steps the cursor; CameraDirector cuts on critical moves and mate
    T->>R: autoplay ended + 3 s (king topple) → stop()
    M-->>R: chunks → Blob → download chess-clip-<timestamp>.mp4|webm
```

[↑ Back to top](#architecture-diagrams)
