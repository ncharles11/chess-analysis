import { useEffect } from 'react';
import { useContainer } from '@/di';
import { useAnalysisActions, useAnalysisStore } from '@/state';

/**
 * Detects the loaded game's opening (ECO + name) as soon as it is loaded, before any engine
 * work: the book is a small lazy chunk. Failures leave the header without an opening name.
 */
export function useOpeningDetection(): void {
  const { detectOpening } = useContainer();
  const game = useAnalysisStore((s) => s.game);
  const { openingDetected } = useAnalysisActions();

  useEffect(() => {
    if (!game) return;
    let current = true;
    detectOpening(game)
      .then((opening) => {
        if (current) openingDetected(game.id, opening);
      })
      .catch((error: unknown) => {
        console.warn('[opening] detection failed', error);
      });
    return () => {
      current = false;
    };
  }, [game, detectOpening, openingDetected]);
}
