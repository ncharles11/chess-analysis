import { useEffect, useRef } from 'react';
import { useAnalysisActions, useAnalysisStore } from '@/state';
import { ClassificationBadge } from '@/shared/ui/ClassificationBadge';

/** Nearest ancestor that scrolls vertically (the panel wrapping the list), or null. */
function scrollContainerOf(element: HTMLElement): HTMLElement | null {
  for (let node = element.parentElement; node; node = node.parentElement) {
    const { overflowY } = getComputedStyle(node);
    if ((overflowY === 'auto' || overflowY === 'scroll') && node.scrollHeight > node.clientHeight) {
      return node;
    }
  }
  return null;
}

/** Move list (§2.4). Click to jump; active move highlighted and kept in view; badge per move once analysed. */
export function MoveList() {
  const plies = useAnalysisStore((s) => s.game?.plies);
  const analysed = useAnalysisStore((s) => s.analysis?.plies);
  const cursor = useAnalysisStore((s) => s.cursor);
  const { goTo } = useAnalysisActions();
  const activeRef = useRef<HTMLButtonElement | null>(null);

  // Keep the active move visible by scrolling the LIST's scroll container only.
  // scrollIntoView() would also scroll the page: on the stacked mobile layout every step
  // would yank the board out of view.
  useEffect(() => {
    const item = activeRef.current;
    const container = item ? scrollContainerOf(item) : null;
    if (!item || !container) return;
    const itemBox = item.getBoundingClientRect();
    const box = container.getBoundingClientRect();
    if (itemBox.top < box.top) container.scrollTop -= box.top - itemBox.top;
    else if (itemBox.bottom > box.bottom) container.scrollTop += itemBox.bottom - box.bottom;
  }, [cursor]);

  if (!plies || plies.length === 0) return null;

  return (
    <ol className="grid grid-cols-[2.5rem_1fr_1fr] gap-x-1 gap-y-0.5 font-mono text-sm">
      {plies.map((ply) => {
        const active = cursor === ply.index + 1;
        const c = analysed?.[ply.index]?.result.classification;
        // A game starting with Black to move (custom FEN) needs "N…" plus an empty White cell.
        const blackOpensTheGame = ply.color === 'b' && ply.index === 0;
        return (
          <li key={ply.index} className="contents">
            {ply.color === 'w' && <span className="text-ink-400">{ply.moveNumber}.</span>}
            {blackOpensTheGame && <span className="text-ink-400">{ply.moveNumber}…</span>}
            {blackOpensTheGame && <span />}
            <button
              ref={active ? activeRef : undefined}
              type="button"
              onClick={() => {
                goTo(ply.index + 1);
              }}
              aria-current={active ? 'step' : undefined}
              className={`flex items-center gap-1.5 rounded px-1.5 py-0.5 text-left hover:bg-white/10 ${active ? 'bg-white/15 text-white' : 'text-ink-200'}`}
            >
              {c && <ClassificationBadge classification={c} size={16} />}
              {ply.san}
            </button>
          </li>
        );
      })}
    </ol>
  );
}
