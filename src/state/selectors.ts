import { DEFAULT_POSITION } from 'chess.js';
import type { Fen, PlyAnalysis, PlyRecord, PositionEvaluation } from '@/domain';
import type { AnalysisState } from './analysisStore';

/** FEN shown on the board at the current cursor. */
export const selectCurrentFen = (s: AnalysisState): Fen => {
  if (!s.game) return DEFAULT_POSITION;
  if (s.cursor === 0) return s.game.initialFen;
  return s.game.plies[s.cursor - 1]?.fenAfter ?? s.game.initialFen;
};

/** The ply that LED to the current position (null at the start). */
export const selectLastPly = (s: AnalysisState): PlyRecord | null =>
  s.cursor === 0 ? null : (s.game?.plies[s.cursor - 1] ?? null);

export const selectLastPlyAnalysis = (s: AnalysisState): PlyAnalysis | null =>
  s.cursor === 0 ? null : (s.analysis?.plies[s.cursor - 1] ?? null);

/** White-POV Win% at the cursor, 50 when unknown. */
export const selectCurrentWhiteWin = (s: AnalysisState): number =>
  s.analysis?.whiteWinCurve[s.cursor] ?? 50;

/** Engine evaluation of the position at the cursor, null before / during analysis. */
export const selectCurrentEvaluation = (s: AnalysisState): PositionEvaluation | null =>
  s.analysis?.positions[s.cursor] ?? null;
