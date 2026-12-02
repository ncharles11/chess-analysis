import { useCallback, useEffect, useState, type RefObject } from 'react';

/** Fullscreen API on an element (showcase / streamer mode). */
export function useFullscreen(ref: RefObject<HTMLElement | null>) {
  const [isFullscreen, setIsFullscreen] = useState(false);
  const supported = typeof document !== 'undefined' && document.fullscreenEnabled;

  useEffect(() => {
    const sync = () => {
      setIsFullscreen(
        document.fullscreenElement !== null && document.fullscreenElement === ref.current,
      );
    };
    document.addEventListener('fullscreenchange', sync);
    return () => {
      document.removeEventListener('fullscreenchange', sync);
    };
  }, [ref]);

  const enter = useCallback(async () => {
    if (!ref.current || document.fullscreenElement) return;
    await ref.current.requestFullscreen({ navigationUI: 'hide' });
  }, [ref]);
  const exit = useCallback(async () => {
    if (document.fullscreenElement) await document.exitFullscreen();
  }, []);
  const toggle = useCallback(() => (document.fullscreenElement ? exit() : enter()), [enter, exit]);
  return { supported, isFullscreen, enter, exit, toggle };
}
