import {
  createAnalyzeGame,
  createDetectOpening,
  createEvaluateRetryAttempt,
  createExplainMove,
  createImportPgn,
  createImportRemoteGame,
  createListRecentGames,
  createSaveAnalysis,
  restoreSavedGame,
  type AccountApi,
  type AnalyzeGameRequest,
  type EngineAnalyzer,
  type ExplanationProvider,
  type GameHistoryRepository,
  type GameProvider,
  type GameSource,
  type ListRecentGamesOptions,
  type LlmConnection,
  type LlmModel,
  type LlmSettingsStore,
  type OpeningBook,
  type RemoteGameSummary,
  type RetryAttemptRequest,
  type RetryOutcome,
  type SavedGameSummary,
  type StreamOptions,
} from '@/application';
import {
  DEFAULT_ANALYSIS_CONFIG,
  createAnalysisConfig,
  type AnalysisConfig,
  type DetectedOpening,
  type GameAnalysis,
  type GameRecord,
  type PlyAnalysis,
  type PositionEvaluation,
} from '@/domain';
import {
  ApiClient,
  ChessComGameSource,
  ChessJsPgnParser,
  HttpAccountApi,
  HttpGameHistoryRepository,
  LichessGameSource,
  LocalStorageLlmSettingsStore,
  OllamaExplanationProvider,
  StockfishWorkerEngine,
  loadStaticOpeningBook,
} from '@/infrastructure';
import { loadEnv, type AppEnv } from '@/shared/config/env';

/**
 * Composition root — the ONLY place that knows concrete adapters.
 * Features receive use cases (functions), never adapters.
 */
export interface AppContainer {
  readonly env: AppEnv;
  readonly defaultConfig: AnalysisConfig;
  readonly importPgn: (pgn: string) => GameRecord;
  /** Lazily boots the engine worker + opening book on first call. */
  readonly analyzeGame: (request: AnalyzeGameRequest) => Promise<GameAnalysis>;
  /** Recent games of a Lichess / Chess.com user, most recent first (§2.1). */
  readonly listRecentGames: (
    provider: GameProvider,
    username: string,
    options?: ListRecentGamesOptions,
  ) => Promise<RemoteGameSummary[]>;
  /** Parses the game picked in the remote list. */
  readonly importRemoteGame: (summary: RemoteGameSummary) => GameRecord;
  /** ECO + name of the game's opening; loads the opening book on first call. */
  readonly detectOpening: (game: GameRecord) => Promise<DetectedOpening | null>;
  /** Phase 3 — accounts (cookie session; works only when the backend is deployed). */
  readonly account: AccountApi;
  /** Phase 3 — the signed-in user's analysed games. */
  readonly history: GameHistoryRepository;
  readonly saveAnalysis: (
    game: GameRecord,
    analysis: GameAnalysis,
    opening: DetectedOpening | null,
  ) => Promise<SavedGameSummary>;
  /** Fetches a saved analysis and turns it back into records the store can load. */
  readonly openSavedGame: (
    id: string,
    signal?: AbortSignal,
  ) => Promise<{ game: GameRecord; analysis: GameAnalysis }>;
  /** Phase 3 — retry mode: rates a move tried in the position before a mistake. */
  readonly evaluateRetryAttempt: (request: RetryAttemptRequest) => Promise<RetryOutcome | null>;
  /** Phase 3 — local LLM (Ollama) explanations. Settings are kept in the browser. */
  readonly llm: {
    readonly settings: LlmSettingsStore;
    readonly listModels: (baseUrl: string, signal?: AbortSignal) => Promise<LlmModel[]>;
    readonly explainMove: (
      connection: LlmConnection,
      ply: PlyAnalysis,
      positionBefore: PositionEvaluation | undefined,
      options: StreamOptions,
    ) => Promise<string>;
  };
  readonly dispose: () => void;
}

export interface ContainerOverrides {
  readonly engine?: EngineAnalyzer;
  readonly openingBook?: OpeningBook;
  readonly gameSources?: Readonly<Record<GameProvider, GameSource>>;
  readonly env?: AppEnv;
  readonly account?: AccountApi;
  readonly history?: GameHistoryRepository;
  readonly explanationProvider?: ExplanationProvider;
  readonly llmSettings?: LlmSettingsStore;
}

export function createContainer(overrides: ContainerOverrides = {}): AppContainer {
  const env = overrides.env ?? loadEnv();
  const pgnParser = new ChessJsPgnParser();
  const defaultConfig = createAnalysisConfig({
    engine: { ...DEFAULT_ANALYSIS_CONFIG.engine, depth: env.engineDepth },
  });

  let engine: EngineAnalyzer | null = overrides.engine ?? null;
  let bootPromise: Promise<(r: AnalyzeGameRequest) => Promise<GameAnalysis>> | null = null;
  let bookPromise: Promise<OpeningBook> | null = null;

  // The book (~90 KB gzipped) is a lazy chunk shared by the analysis and the opening header.
  const openingBook = (): Promise<OpeningBook> => {
    bookPromise ??= (
      overrides.openingBook ? Promise.resolve(overrides.openingBook) : loadStaticOpeningBook()
    ).catch((err: unknown) => {
      bookPromise = null; // allow a retry (e.g. the chunk failed to download)
      throw err;
    });
    return bookPromise;
  };

  let enginePromise: Promise<EngineAnalyzer> | null = null;
  // One engine for the analysis and retry mode: its search queue serialises both.
  const bootedEngine = (): Promise<EngineAnalyzer> => {
    enginePromise ??= (async () => {
      engine ??= new StockfishWorkerEngine(env.engineFlavor);
      await engine.init();
      return engine;
    })().catch((err: unknown) => {
      enginePromise = null;
      throw err;
    });
    return enginePromise;
  };
  const boot = async () => {
    const [book, booted] = await Promise.all([openingBook(), bootedEngine()]);
    return createAnalyzeGame({ engine: booted, openingBook: book });
  };
  const apiClient = new ApiClient(env.apiBaseUrl);
  const account = overrides.account ?? new HttpAccountApi(apiClient);
  const history = overrides.history ?? new HttpGameHistoryRepository(apiClient);
  const explanationProvider = overrides.explanationProvider ?? new OllamaExplanationProvider();

  const gameSources = overrides.gameSources ?? {
    lichess: new LichessGameSource(env.lichessApiBase),
    chesscom: new ChessComGameSource(env.chesscomApiBase),
  };

  return {
    env,
    defaultConfig,
    importPgn: createImportPgn({ pgnParser }),
    analyzeGame: async (request) => {
      bootPromise ??= boot().catch((err: unknown) => {
        bootPromise = null; // allow retry after a failed boot
        throw err;
      });
      const run = await bootPromise;
      return run(request);
    },
    listRecentGames: createListRecentGames({ sources: gameSources }),
    importRemoteGame: createImportRemoteGame({ pgnParser }),
    detectOpening: async (game) => createDetectOpening({ openingBook: await openingBook() })(game),
    account,
    history,
    saveAnalysis: createSaveAnalysis({ history }),
    openSavedGame: async (id, signal) =>
      restoreSavedGame(await history.get(id, signal ? { signal } : {})),
    evaluateRetryAttempt: createEvaluateRetryAttempt({ engine: bootedEngine }),
    llm: {
      settings: overrides.llmSettings ?? new LocalStorageLlmSettingsStore(),
      listModels: (baseUrl, signal) =>
        explanationProvider.listModels(baseUrl, signal ? { signal } : {}),
      explainMove: createExplainMove({ provider: explanationProvider }),
    },
    dispose: () => engine?.dispose(),
  };
}
