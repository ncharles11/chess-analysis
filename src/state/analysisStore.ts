import { create } from 'zustand';
import type { DetectedOpening, GameAnalysis, GameRecord } from '@/domain';

export type AnalysisStatus = 'idle' | 'analyzing' | 'done' | 'error';
export type ViewMode = '2d' | '3d';
export type Orientation = 'white' | 'black';
/** §2.5 camera presets of the 3D board (definitions in features/board3d/cameraPresets.ts). */
export type CameraPresetId = 'broadcast' | 'player' | 'top-down' | 'low-angle';

export interface LoadGameOptions {
  /** Start the analysis as soon as the game is shown (games picked from a Lichess / Chess.com list). */
  readonly autoAnalyze?: boolean;
}

/** Positions done out of total, plus the live depth of the position being searched. */
export interface AnalysisProgressState {
  readonly done: number;
  readonly total: number;
  /** Depth of the latest complete MultiPV set of the CURRENT search; null between positions. */
  readonly depth: number | null;
  readonly targetDepth: number | null;
}

export interface AnalysisState {
  readonly game: GameRecord | null;
  readonly analysis: GameAnalysis | null;
  readonly status: AnalysisStatus;
  readonly progress: AnalysisProgressState | null;
  readonly error: string | null;
  /**
   * Index into game positions: 0 = initial position, i = after ply i-1.
   * SHARED by the 2D and 3D boards — this is what makes the toggle lossless (§2.5).
   */
  readonly cursor: number;
  readonly orientation: Orientation;
  readonly viewMode: ViewMode;
  readonly showBestMoveArrow: boolean;
  /** Set by loadGame(…, { autoAnalyze: true }); the page starts the run and clears it. */
  readonly pendingAutoAnalysis: boolean;
  /** ECO + name of the loaded game's opening; null until detected or when out of book. */
  readonly opening: DetectedOpening | null;
  /** Kept across 2D/3D toggles, like the cursor. */
  readonly cameraPreset: CameraPresetId;
  /** Id of the saved copy of the CURRENT analysis in the user's history, if any (Phase 3). */
  readonly savedGameId: string | null;
}

export interface AnalysisActions {
  loadGame: (game: GameRecord, options?: LoadGameOptions) => void;
  /** A game opened from the history: shown with its saved analysis, no engine run needed. */
  loadAnalyzedGame: (game: GameRecord, analysis: GameAnalysis, savedGameId: string) => void;
  /** The current analysis was saved to the history (or the saved copy was deleted: null). */
  analysisSaved: (savedGameId: string | null) => void;
  /** The page picked up `pendingAutoAnalysis`. */
  autoAnalysisStarted: () => void;
  /** Result of opening detection; ignored if another game was loaded meanwhile. */
  openingDetected: (gameId: string, opening: DetectedOpening | null) => void;
  /**
   * A move was played on the board in a manual game: the new record replaces the game, the
   * (now stale) analysis is dropped and the cursor follows the new last ply.
   */
  manualGameUpdated: (game: GameRecord) => void;
  setCameraPreset: (preset: CameraPresetId) => void;
  /** Back to the empty state (import form). */
  clearGame: () => void;
  analysisStarted: (total: number) => void;
  analysisProgressed: (done: number, total: number) => void;
  /** Live depth inside the current position's search. */
  analysisSearchProgressed: (depth: number, targetDepth: number) => void;
  analysisSucceeded: (analysis: GameAnalysis) => void;
  analysisFailed: (message: string) => void;
  /** User cancelled a running analysis: back to idle, no partial result. */
  analysisCancelled: () => void;
  goTo: (cursor: number) => void;
  step: (delta: number) => void;
  goToStart: () => void;
  goToEnd: () => void;
  flipBoard: () => void;
  setViewMode: (mode: ViewMode) => void;
  toggleBestMoveArrow: () => void;
}

const initialState: AnalysisState = {
  game: null,
  analysis: null,
  status: 'idle',
  progress: null,
  error: null,
  cursor: 0,
  orientation: 'white',
  viewMode: '2d',
  showBestMoveArrow: true,
  pendingAutoAnalysis: false,
  opening: null,
  cameraPreset: 'broadcast',
  savedGameId: null,
};

/** Preferences that survive loading another game. */
const keptPreferences = (s: AnalysisState) => ({
  orientation: s.orientation,
  viewMode: s.viewMode,
  showBestMoveArrow: s.showBestMoveArrow,
  cameraPreset: s.cameraPreset,
});

const maxCursor = (s: AnalysisState): number => s.game?.plies.length ?? 0;
const clampCursor = (s: AnalysisState, c: number): number => Math.max(0, Math.min(maxCursor(s), c));

export const useAnalysisStore = create<AnalysisState & { actions: AnalysisActions }>()((set) => ({
  ...initialState,
  actions: {
    loadGame: (game, options = {}) =>
      set((s) => ({
        ...initialState,
        ...keptPreferences(s),
        game,
        pendingAutoAnalysis: options.autoAnalyze ?? false,
      })),
    loadAnalyzedGame: (game, analysis, savedGameId) =>
      set((s) => ({
        ...initialState,
        ...keptPreferences(s),
        game,
        analysis,
        status: 'done',
        savedGameId,
      })),
    analysisSaved: (savedGameId) => set({ savedGameId }),
    clearGame: () => set((s) => ({ ...initialState, ...keptPreferences(s) })),
    autoAnalysisStarted: () => set({ pendingAutoAnalysis: false }),
    openingDetected: (gameId, opening) => set((s) => (s.game?.id === gameId ? { opening } : {})),
    manualGameUpdated: (game) =>
      set({
        game,
        analysis: null,
        status: 'idle',
        progress: null,
        error: null,
        cursor: game.plies.length,
        savedGameId: null,
      }),
    setCameraPreset: (cameraPreset) => set({ cameraPreset }),
    analysisStarted: (total) =>
      set({
        status: 'analyzing',
        progress: { done: 0, total, depth: null, targetDepth: null },
        error: null,
        analysis: null,
      }),
    analysisProgressed: (done, total) =>
      set((s) => ({
        progress: { done, total, depth: null, targetDepth: s.progress?.targetDepth ?? null },
      })),
    analysisSearchProgressed: (depth, targetDepth) =>
      set((s) => (s.progress ? { progress: { ...s.progress, depth, targetDepth } } : {})),
    analysisSucceeded: (analysis) =>
      set({ status: 'done', analysis, progress: null, savedGameId: null }),
    analysisFailed: (message) => set({ status: 'error', error: message, progress: null }),
    analysisCancelled: () =>
      set((s) => (s.status === 'analyzing' ? { status: 'idle', progress: null } : {})),
    goTo: (cursor) => set((s) => ({ cursor: clampCursor(s, cursor) })),
    step: (delta) => set((s) => ({ cursor: clampCursor(s, s.cursor + delta) })),
    goToStart: () => set({ cursor: 0 }),
    goToEnd: () => set((s) => ({ cursor: maxCursor(s) })),
    flipBoard: () => set((s) => ({ orientation: s.orientation === 'white' ? 'black' : 'white' })),
    setViewMode: (viewMode) => set({ viewMode }),
    toggleBestMoveArrow: () => set((s) => ({ showBestMoveArrow: !s.showBestMoveArrow })),
  },
}));

export const useAnalysisActions = (): AnalysisActions => useAnalysisStore((s) => s.actions);
