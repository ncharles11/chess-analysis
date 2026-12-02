import {
  buildClassificationInputs,
  classifyMove,
  countClassifications,
  gameAccuracy,
  gamePositions,
  plyAccuracy,
  sideToMove,
  terminalState,
  uciToSan,
  whiteWinPercent,
  type AnalysisConfig,
  type Color,
  type Fen,
  type GameAnalysis,
  type GameRecord,
  type PlayerSummary,
  type PlyAnalysis,
  type PositionEvaluation,
} from '@/domain';
import type { EngineAnalyzer, EngineProgress } from '../ports/EngineAnalyzer';
import type { OpeningBook } from '../ports/OpeningBook';

/** Adapters required by `createAnalyzeGame`, injected by the composition root. */
export interface AnalyzeGameDeps {
  readonly engine: EngineAnalyzer;
  readonly openingBook: OpeningBook;
}

/** Progress of one analysis run, counted in positions. */
export interface AnalysisProgress {
  /** Positions analysed so far (0..total). */
  readonly done: number;
  /** plies + 1. */
  readonly total: number;
}

/**
 * Live progress INSIDE one position's search, forwarded from the engine's `EngineProgress`
 * each time a deeper complete MultiPV set is available.
 */
export interface SearchProgress {
  /** Index of the position being searched (0 = initial position). */
  readonly positionIndex: number;
  /** plies + 1. */
  readonly total: number;
  /** Depth of the latest complete MultiPV set. */
  readonly depth: number;
  /** Depth the search is running to (`config.engine.depth`). */
  readonly targetDepth: number;
  /** The engine's provisional evaluation at `depth`. */
  readonly partial: PositionEvaluation;
}

/** One analysis run: the game, the effective configuration, and optional cancellation and progress callbacks. */
export interface AnalyzeGameRequest {
  readonly game: GameRecord;
  readonly config: AnalysisConfig;
  readonly signal?: AbortSignal;
  /** Called once per finished position (and once with done = 0 before the first search). */
  readonly onProgress?: (p: AnalysisProgress) => void;
  /** Called during a position's search, at every new complete depth. */
  readonly onSearchProgress?: (p: SearchProgress) => void;
}

const abortError = (): DOMException => new DOMException('Analysis aborted', 'AbortError');

function throwIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw abortError();
}

/**
 * Game-over positions (checkmate / stalemate) are scored without a search: the
 * use case never asks the engine about them, whatever the adapter would do.
 */
function terminalEvaluation(fen: Fen): PositionEvaluation | null {
  const terminal = terminalState(fen);
  return terminal === null ? null : { fen, depth: 0, lines: [], terminal };
}

/** Builds the engine options, forwarding EngineProgress as SearchProgress for this position. */
function searchOptions(
  positionIndex: number,
  total: number,
  { config, signal, onSearchProgress }: AnalyzeGameRequest,
): Parameters<EngineAnalyzer['analyzePosition']>[2] {
  const onProgress: ((p: EngineProgress) => void) | undefined = onSearchProgress
    ? ({ partial }) => {
        onSearchProgress({
          positionIndex,
          total,
          depth: partial.depth,
          targetDepth: config.engine.depth,
          partial,
        });
      }
    : undefined;
  return { ...(signal ? { signal } : {}), ...(onProgress ? { onProgress } : {}) };
}

async function evaluatePositions(
  engine: EngineAnalyzer,
  fens: readonly Fen[],
  request: AnalyzeGameRequest,
): Promise<PositionEvaluation[]> {
  const { config, signal, onProgress } = request;
  const evaluations: PositionEvaluation[] = [];
  // Sequential on purpose: the engine serves one search at a time and the hash
  // table carries useful information from one ply to the next.
  for (const [index, fen] of fens.entries()) {
    throwIfAborted(signal);
    const evaluation =
      terminalEvaluation(fen) ??
      (await engine.analyzePosition(
        fen,
        config.engine,
        searchOptions(index, fens.length, request),
      ));
    evaluations.push(evaluation);
    onProgress?.({ done: evaluations.length, total: fens.length });
  }
  throwIfAborted(signal);
  return evaluations;
}

function playerSummary(
  plies: readonly PlyAnalysis[],
  color: Color,
  accuracy: number,
): PlayerSummary {
  return {
    accuracy,
    counts: countClassifications(
      plies.filter((p) => p.ply.color === color).map((p) => p.result.classification),
    ),
  };
}

/**
 * Phase 1 — the analysis orchestration. Note: this use case has NO write access
 * to UI state; it returns a GameAnalysis and the caller (features hook) stores it.
 *
 * Steps (architecture.md §6.3):
 *  1. positions = gamePositions(game); for each FEN (sequentially, honouring signal):
 *       evaluation = terminal ? { terminal, lines: [] } : await engine.analyzePosition(...); onProgress.
 *  2. bookFlags[i] = openingBook.isBookPosition(plies[i].fenAfter)
 *  3. inputs = buildClassificationInputs(game, evaluations, bookFlags)
 *  4. results = inputs.map((i) => classifyMove(i, config))
 *  5. per-move accuracy = plyAccuracy() — the SAME rule the aggregate uses (Theory = 100 under
 *     'score-100'; shown but not counted under 'exclude')
 *  6. whiteWinCurve = evaluations.map(whiteWinPercent); accuracy = gameAccuracy(...)
 *  7. summary counts per colour via countClassifications
 *
 * Rejects with a DOMException named 'AbortError' when `signal` aborts.
 */
export const createAnalyzeGame =
  ({ engine, openingBook }: AnalyzeGameDeps) =>
  async (request: AnalyzeGameRequest): Promise<GameAnalysis> => {
    const { game, config } = request;
    const fens = gamePositions(game);
    request.onProgress?.({ done: 0, total: fens.length });

    const positions = await evaluatePositions(engine, fens, request);
    const bookFlags = game.plies.map((p) => openingBook.isBookPosition(p.fenAfter));
    const inputs = buildClassificationInputs(game, positions, bookFlags);

    const plies: PlyAnalysis[] = inputs.map((input, i) => {
      const result = classifyMove(input, config);
      const ply = game.plies[i];
      if (!ply) throw new RangeError(`Missing ply ${i}`);
      const { value, counted } = plyAccuracy(
        {
          color: ply.color,
          classification: result.classification,
          deltaWin: result.metrics.deltaWin,
        },
        config.accuracy,
      );
      return {
        ply,
        input,
        result,
        accuracy: value,
        countsTowardAccuracy: counted,
        bestMoveSan: uciToSan(input.fenBefore, input.best1.move),
      };
    });

    const whiteWinCurve = positions.map((p, i) => whiteWinPercent(p, sideToMove(fens[i] ?? p.fen)));
    const accuracy = gameAccuracy(
      plies.map((p) => ({
        color: p.ply.color,
        classification: p.result.classification,
        deltaWin: p.result.metrics.deltaWin,
      })),
      whiteWinCurve,
      config.accuracy,
    );

    return {
      gameId: game.id,
      config,
      positions,
      plies,
      whiteWinCurve,
      accuracy,
      summary: {
        w: playerSummary(plies, 'w', accuracy.w),
        b: playerSummary(plies, 'b', accuracy.b),
      },
    };
  };
