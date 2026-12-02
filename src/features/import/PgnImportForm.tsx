import { useId, useState, type ChangeEvent, type SyntheticEvent } from 'react';
import { useContainer } from '@/di';
import { useAnalysisActions } from '@/state';
import { SAMPLE_PGN } from './samplePgn';

const MAX_PGN_BYTES = 2 * 1024 * 1024;

/** §2.1 PGN import: paste or upload a `.pgn` file (first game of a multi-game file, D10). */
export function PgnImportForm({ onImported }: { onImported?: () => void }) {
  const { importPgn } = useContainer();
  const { loadGame } = useAnalysisActions();
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const textareaId = useId();

  const submit = (pgn: string) => {
    try {
      loadGame(importPgn(pgn));
      setError(null);
      onImported?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid PGN');
    }
  };

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > MAX_PGN_BYTES) {
      setError('File too large (max 2 MB)');
      return;
    }
    const content = await file.text();
    setText(content);
    submit(content);
  };

  const onSubmit = (e: SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    submit(text);
  };

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3" aria-label="Import a PGN">
      <label htmlFor={textareaId} className="text-sm font-medium text-ink-300">
        Paste a PGN
      </label>
      <textarea
        id={textareaId}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
        }}
        rows={8}
        spellCheck={false}
        className="rounded-lg border border-white/10 bg-black/30 p-3 font-mono text-xs text-ink-100 outline-none focus:ring-2 focus:ring-accent"
        placeholder={'[Event "?"]\n\n1. e4 e5 2. Nf3 ...'}
      />
      <div className="flex items-center justify-between gap-3">
        <label className="cursor-pointer text-sm text-ink-300 underline-offset-4 hover:underline">
          …or upload a .pgn
          <input
            type="file"
            accept=".pgn,application/x-chess-pgn,text/plain"
            className="sr-only"
            onChange={(e) => void onFile(e)}
          />
        </label>
        <div className="flex gap-2">
          <button
            type="button"
            className="btn-ghost"
            onClick={() => {
              setText(SAMPLE_PGN);
              submit(SAMPLE_PGN);
            }}
          >
            Try a sample
          </button>
          <button type="submit" className="btn-primary" disabled={text.trim().length === 0}>
            Load game
          </button>
        </div>
      </div>
      {error && (
        <p role="alert" className="text-sm text-classification-blunder">
          {error}
        </p>
      )}
    </form>
  );
}
