import { useEffect } from 'react';
import { useAnalysisActions, useAnalysisStore, useBroadcastStore } from '@/state';

/**
 * Steps through the game on a timer while autoplay is on (broadcast / showcase mode, §2.5).
 * Starting at the end rewinds first; reaching the end stops.
 */
export function useAutoplay() {
  const autoplay = useBroadcastStore((s) => s.autoplay);
  const interval = useBroadcastStore((s) => s.autoplayIntervalMs);
  const { setAutoplay } = useBroadcastStore((s) => s.actions);
  const cursor = useAnalysisStore((s) => s.cursor);
  const plyCount = useAnalysisStore((s) => s.game?.plies.length ?? 0);
  const { step } = useAnalysisActions();

  useEffect(() => {
    if (!autoplay) return;
    if (cursor >= plyCount) {
      setAutoplay(false);
      return;
    }
    const timer = window.setTimeout(() => {
      step(1);
    }, interval);
    return () => {
      window.clearTimeout(timer);
    };
  }, [autoplay, cursor, plyCount, interval, step, setAutoplay]);

  const toggleAutoplay = () => {
    if (!autoplay && cursor >= plyCount) useAnalysisStore.getState().actions.goToStart();
    setAutoplay(!autoplay);
  };
  return { autoplay, toggleAutoplay };
}
