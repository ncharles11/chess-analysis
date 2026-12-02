import { useState } from 'react';
import { selectRetryItems, type RetryScope } from '@/domain';
import { useAnalysisStore, useRetryStore } from '@/state';

/** "Retry mistakes" entry point under the analysis: pick a side, then start. */
export function RetryLauncher() {
  const analysis = useAnalysisStore((s) => s.analysis);
  const { start } = useRetryStore((s) => s.actions);
  const [scope, setScope] = useState<RetryScope>('both');
  if (!analysis) return null;
  const count = selectRetryItems(analysis, scope).length;
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <button
        type="button"
        className="btn-ghost"
        disabled={count === 0}
        onClick={() => {
          start(selectRetryItems(analysis, scope), scope);
        }}
      >
        Retry mistakes ({count})
      </button>
      <select
        aria-label="Side to retry"
        value={scope}
        onChange={(e) => {
          const value = e.target.value;
          if (value === 'w' || value === 'b' || value === 'both') setScope(value);
        }}
        className="rounded-md border border-white/10 bg-black/30 px-2 py-1 text-ink-100"
      >
        <option value="both">both sides</option>
        <option value="w">as White</option>
        <option value="b">as Black</option>
      </select>
    </div>
  );
}
