import { useCallback } from 'react';
import { createManualGame, isPromotionMove, playManualMove } from '@/domain';
import { useAnalysisActions, useAnalysisStore } from '@/state';
import { selectCurrentFen } from '@/state/selectors';

/** Promotions from a drag are to a queen; under-promotion needs a PGN or FEN for now. */
const AUTO_PROMOTION = 'q';

/**
 * §2.1 manual entry on the 2D board. Moves are allowed when no game is loaded (the first move
 * starts a manual game from the initial position) or when the loaded game is a manual one,
 * and never while an analysis runs. Playing at an earlier cursor starts a new line from there.
 */
export function useManualMove() {
  const game = useAnalysisStore((s) => s.game);
  const cursor = useAnalysisStore((s) => s.cursor);
  const fen = useAnalysisStore(selectCurrentFen);
  const analyzing = useAnalysisStore((s) => s.status === 'analyzing');
  const { manualGameUpdated } = useAnalysisActions();

  const canPlay = !analyzing && (game === null || game.source === 'manual');

  const playMove = useCallback(
    (from: string, to: string): boolean => {
      if (!canPlay) return false;
      const base = game ?? createManualGame();
      const next = playManualMove(base, cursor, {
        from,
        to,
        ...(isPromotionMove(fen, from, to) ? { promotion: AUTO_PROMOTION } : {}),
      });
      if (!next) return false;
      manualGameUpdated(next);
      return true;
    },
    [canPlay, game, cursor, fen, manualGameUpdated],
  );

  return { canPlay, playMove };
}
