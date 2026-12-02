import { useId, useState, type KeyboardEvent } from 'react';
import { GlassPanel } from '@/shared/ui/GlassPanel';
import { PgnImportForm } from './PgnImportForm';
import { PositionSetupForm } from './PositionSetupForm';
import { RemoteGamesImport } from './RemoteGamesImport';

const TABS = [
  { id: 'pgn', label: 'PGN' },
  { id: 'lichess', label: 'Lichess' },
  { id: 'chesscom', label: 'Chess.com' },
  { id: 'board', label: 'Board' },
] as const;
type TabId = (typeof TABS)[number]['id'];

/** §2.1 import entry point: PGN paste/upload, public APIs by username, manual entry. */
export function ImportPanel() {
  const [active, setActive] = useState<TabId>('pgn');
  const baseId = useId();

  // WAI-ARIA tabs: arrow keys move between tabs.
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const delta = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (delta === 0) return;
    e.preventDefault();
    e.stopPropagation(); // do not also step through the game
    const index = TABS.findIndex((t) => t.id === active);
    const next = TABS[(index + delta + TABS.length) % TABS.length];
    if (next) {
      setActive(next.id);
      document.getElementById(`${baseId}-tab-${next.id}`)?.focus();
    }
  };

  return (
    <GlassPanel className="flex flex-col gap-3 p-4" aria-label="Import a game">
      <div role="tablist" aria-label="Import source" className="flex gap-1" onKeyDown={onKeyDown}>
        {TABS.map((tab) => (
          <button
            key={tab.id}
            id={`${baseId}-tab-${tab.id}`}
            type="button"
            role="tab"
            aria-selected={active === tab.id}
            aria-controls={`${baseId}-panel`}
            tabIndex={active === tab.id ? 0 : -1}
            onClick={() => {
              setActive(tab.id);
            }}
            className={`rounded-md px-2.5 py-1 text-sm ${active === tab.id ? 'bg-white/15 text-white' : 'text-ink-300 hover:bg-white/5'}`}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <div id={`${baseId}-panel`} role="tabpanel" aria-labelledby={`${baseId}-tab-${active}`}>
        {active === 'pgn' && <PgnImportForm />}
        {(active === 'lichess' || active === 'chesscom') && (
          <RemoteGamesImport key={active} provider={active} />
        )}
        {active === 'board' && <PositionSetupForm />}
      </div>
    </GlassPanel>
  );
}
