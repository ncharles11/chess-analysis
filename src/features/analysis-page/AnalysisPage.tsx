import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import type { PlayerInfo } from '@/domain';
import { useContainer } from '@/di';
import {
  useAnalysisActions,
  useAnalysisStore,
  useRetryStore,
  type AnalysisProgressState,
} from '@/state';
import { GlassPanel } from '@/shared/ui/GlassPanel';
import { Board2D } from '@/features/board2d/Board2D';
import { EvalBar } from '@/features/eval-bar/EvalBar';
import { MoveList } from '@/features/move-list/MoveList';
import { ImportPanel } from '@/features/import/ImportPanel';
import { ExportReportButton } from '@/features/report-export/ExportReportButton';
import { SummaryTable } from '@/features/summary/SummaryTable';
import { ExplainMove } from '@/features/explanations/ExplainMove';
import { SaveAnalysisButton } from '@/features/history/SaveAnalysisButton';
import { RetryBoard } from '@/features/retry/RetryBoard';
import { RetryLauncher } from '@/features/retry/RetryLauncher';
import { RetryPanel } from '@/features/retry/RetryPanel';
import { useAutoplay } from './useAutoplay';
import { MoveInsight } from './MoveInsight';
import { useKeyboardNavigation } from './useKeyboardNavigation';
import { useOpeningDetection } from './useOpeningDetection';
import { useRunAnalysis } from './useRunAnalysis';

const Board3D = lazy(() => import('@/features/board3d/Board3D'));
// Recharts (~400 KB) is only needed once an analysis exists: keep it out of the first load.
const EvalGraph = lazy(() =>
  import('@/features/eval-graph/EvalGraph').then((m) => ({ default: m.EvalGraph })),
);

/** Depths offered in the UI; the env default (VITE_ENGINE_DEPTH) is always included. */
const DEPTH_CHOICES = [10, 12, 14, 16, 18, 20, 22] as const;

const playerLabel = (player: PlayerInfo): string =>
  [player.title, player.name, player.rating === null ? null : `(${player.rating})`]
    .filter((part) => part !== null)
    .join(' ');

/** Positions done plus the fraction of the current search, so the bar moves within a position. */
const progressValue = ({ done, total, depth, targetDepth }: AnalysisProgressState): number =>
  Math.min(total, done + (depth !== null && targetDepth ? Math.min(1, depth / targetDepth) : 0));

const progressLabel = ({ done, total, depth, targetDepth }: AnalysisProgressState): string => {
  if (done === 0 && depth === null) return 'Starting Stockfish…';
  const position = `Analysing position ${Math.min(done + 1, total)} / ${total}`;
  return depth !== null && targetDepth !== null
    ? `${position} · depth ${depth} / ${targetDepth}`
    : position;
};

/** Main screen (§2.4 / §4): board + eval bar left, analysis panel right; stacked on mobile. */
export function AnalysisPage() {
  useKeyboardNavigation();
  useOpeningDetection();
  const game = useAnalysisStore((s) => s.game);
  const opening = useAnalysisStore((s) => s.opening);
  const pendingAutoAnalysis = useAnalysisStore((s) => s.pendingAutoAnalysis);
  const analysis = useAnalysisStore((s) => s.analysis);
  const status = useAnalysisStore((s) => s.status);
  const progress = useAnalysisStore((s) => s.progress);
  const error = useAnalysisStore((s) => s.error);
  const viewMode = useAnalysisStore((s) => s.viewMode);
  const { setViewMode, flipBoard, step, goToStart, goToEnd, clearGame, autoAnalysisStarted } =
    useAnalysisActions();
  const retrying = useRetryStore((s) => s.active);
  const stopRetry = useRetryStore((s) => s.actions.stop);
  const { autoplay, toggleAutoplay } = useAutoplay();
  const { run, cancel } = useRunAnalysis();
  const { defaultConfig } = useContainer();
  const [depth, setDepth] = useState(defaultConfig.engine.depth);

  // A game picked from a Lichess / Chess.com list is analysed right away (§2.1 flow).
  useEffect(() => {
    if (!pendingAutoAnalysis || !game) return;
    autoAnalysisStarted();
    void run({ depth });
  }, [pendingAutoAnalysis, game, run, depth, autoAnalysisStarted]);
  // Another game (or "New game") ends a retry session on the previous one. Not on mount: opening
  // a saved game from the history starts its retry session before this page mounts.
  const retryGame = useRef(game);
  useEffect(() => {
    if (retryGame.current === game) return;
    retryGame.current = game;
    stopRetry();
  }, [game, stopRetry]);
  const depthOptions = [...new Set([...DEPTH_CHOICES, defaultConfig.engine.depth])].sort(
    (a, b) => a - b,
  );

  return (
    <main className="mx-auto grid max-w-7xl gap-6 p-4 lg:grid-cols-[minmax(0,1fr)_24rem] lg:p-8">
      <section aria-label="Board" className="flex gap-3">
        <EvalBar />
        <div className="flex flex-1 flex-col gap-3">
          {retrying ? (
            <RetryBoard />
          ) : viewMode === '2d' ? (
            <Board2D />
          ) : (
            <Suspense
              fallback={
                <div className="aspect-square w-full animate-pulse rounded-xl bg-white/5" />
              }
            >
              <Board3D />
            </Suspense>
          )}
          {!retrying && (
            <GlassPanel className="flex items-center justify-between gap-2 p-2">
              <div className="flex gap-1">
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={goToStart}
                  aria-label="First move"
                >
                  ⏮
                </button>
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={() => {
                    step(-1);
                  }}
                  aria-label="Previous move"
                >
                  ◀
                </button>
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={() => {
                    step(1);
                  }}
                  aria-label="Next move"
                >
                  ▶
                </button>
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={goToEnd}
                  aria-label="Last move"
                >
                  ⏭
                </button>
                <button
                  type="button"
                  className="btn-ghost"
                  aria-pressed={autoplay}
                  disabled={!game || game.plies.length === 0}
                  onClick={toggleAutoplay}
                  aria-label={autoplay ? 'Pause autoplay' : 'Autoplay'}
                >
                  {autoplay ? '⏸' : '⏵⏵'}
                </button>
              </div>
              <div className="flex gap-1">
                <button type="button" className="btn-ghost" onClick={flipBoard}>
                  Flip
                </button>
                <button
                  type="button"
                  className="btn-ghost"
                  aria-pressed={viewMode === '3d'}
                  onClick={() => {
                    setViewMode(viewMode === '2d' ? '3d' : '2d');
                  }}
                >
                  {viewMode === '2d' ? '3D' : '2D'}
                </button>
              </div>
            </GlassPanel>
          )}
        </div>
      </section>

      <aside className="flex flex-col gap-4">
        {retrying ? (
          <GlassPanel className="p-4">
            <RetryPanel />
          </GlassPanel>
        ) : !game ? (
          <ImportPanel />
        ) : (
          <GlassPanel className="flex flex-col gap-4 p-4">
            <header className="flex flex-col gap-3">
              <div className="flex items-start justify-between gap-3">
                <h1 className="text-lg font-semibold leading-tight">
                  {playerLabel(game.white)} <span className="text-ink-400">vs</span>{' '}
                  {playerLabel(game.black)}
                  <span className="mt-0.5 block text-xs font-normal text-ink-400">
                    {game.result} · {game.plies.length} plies
                    {game.source === 'manual' && ' · manual entry: drag pieces to add moves'}
                  </span>
                  {opening && (
                    <span className="mt-0.5 block text-xs font-normal text-ink-300">
                      <span className="font-mono text-classification-theory">{opening.eco}</span>{' '}
                      {opening.name}
                    </span>
                  )}
                </h1>
                <button type="button" className="btn-ghost shrink-0" onClick={clearGame}>
                  New game
                </button>
              </div>
              <div className="flex items-center justify-between gap-2">
                <label className="flex items-center gap-2 text-sm text-ink-300">
                  Depth
                  <select
                    value={depth}
                    disabled={status === 'analyzing'}
                    onChange={(e) => {
                      setDepth(Number(e.target.value));
                    }}
                    className="rounded-md border border-white/10 bg-black/30 px-2 py-1 text-ink-100"
                  >
                    {depthOptions.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </label>
                {status === 'analyzing' ? (
                  <button type="button" className="btn-ghost" onClick={cancel}>
                    Cancel
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn-primary"
                    disabled={game.plies.length === 0}
                    onClick={() => void run({ depth })}
                  >
                    {analysis ? 'Re-analyse' : 'Analyse'}
                  </button>
                )}
              </div>
            </header>
            {progress && (
              <div className="flex flex-col gap-1">
                <progress
                  className="w-full accent-accent"
                  value={progressValue(progress)}
                  max={progress.total}
                  aria-label="Analysis progress"
                />
                <p className="text-xs tabular-nums text-ink-400">{progressLabel(progress)}</p>
              </div>
            )}
            {error && (
              <p role="alert" className="text-sm text-classification-blunder">
                {error}
              </p>
            )}
            {!analysis && status === 'idle' && (
              <p className="text-sm text-ink-400">
                Run the analysis to classify every move and compute both players&apos; accuracy.
              </p>
            )}
            {analysis && <MoveInsight />}
            {analysis && <ExplainMove />}
            {analysis && (
              <Suspense
                fallback={<div className="h-[140px] animate-pulse rounded-lg bg-white/5" />}
              >
                <EvalGraph analysis={analysis} />
              </Suspense>
            )}
            {analysis && (
              <SummaryTable white={game.white} black={game.black} summary={analysis.summary} />
            )}
            {analysis && (
              <div className="flex flex-wrap items-center gap-2">
                <ExportReportButton />
                <SaveAnalysisButton />
                <RetryLauncher />
              </div>
            )}
            <div className="max-h-[40vh] overflow-y-auto pr-1">
              <MoveList />
            </div>
          </GlassPanel>
        )}
        <footer className="px-1 text-xs text-ink-400">
          Analysis by{' '}
          <a
            className="underline underline-offset-2 hover:text-ink-200"
            href="https://github.com/official-stockfish/Stockfish"
            target="_blank"
            rel="noreferrer"
          >
            Stockfish
          </a>{' '}
          (
          <a
            className="underline underline-offset-2 hover:text-ink-200"
            href={`${import.meta.env.BASE_URL}engine/Copying.txt`}
            target="_blank"
            rel="noreferrer"
          >
            GPL-3.0
          </a>
          ), compiled to WebAssembly by{' '}
          <a
            className="underline underline-offset-2 hover:text-ink-200"
            href="https://github.com/nmrugg/stockfish.js"
            target="_blank"
            rel="noreferrer"
          >
            stockfish.js
          </a>
          . Runs entirely in your browser.
        </footer>
      </aside>
    </main>
  );
}
