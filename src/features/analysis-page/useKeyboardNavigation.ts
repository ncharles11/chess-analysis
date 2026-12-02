import { useEffect } from 'react';
import { useAnalysisActions } from '@/state';

/** Elements whose own arrow / Home / End behaviour must not be hijacked. */
const OWN_KEYS_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);

/**
 * ← / → step, Home / End jump, F flips (§2.4). Ignored while typing in form fields, inside
 * ARIA tabs, with a modifier held (browser shortcuts), or when a widget already handled the key.
 */
export function useKeyboardNavigation() {
  const { step, goToStart, goToEnd, flipBoard } = useAnalysisActions();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      // The target is not always an element (window, document): only elements can opt out.
      const t = e.target;
      if (
        t instanceof HTMLElement &&
        (OWN_KEYS_TAGS.has(t.tagName) || t.isContentEditable || t.getAttribute('role') === 'tab')
      )
        return;
      const handlers: Record<string, () => void> = {
        ArrowLeft: () => {
          step(-1);
        },
        ArrowRight: () => {
          step(1);
        },
        Home: goToStart,
        End: goToEnd,
        f: flipBoard,
        F: flipBoard,
      };
      const h = handlers[e.key];
      if (h) {
        e.preventDefault();
        h();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [step, goToStart, goToEnd, flipBoard]);
}
