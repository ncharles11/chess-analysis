import { useState } from 'react';
import { useContainer } from '@/di';
import { useLlmStore, useUiStore } from '@/state';
import { Modal } from '@/shared/ui/Modal';
import { pickDefaultModel } from './llmMessages';
import { useProbeOllama } from './useLlmBootstrap';

/** Settings of the local LLM (Ollama): base URL, model picker, connection test. */
export function LlmSettingsDialog() {
  const open = useUiStore((s) => s.llmSettingsOpen);
  const { setLlmSettingsOpen } = useUiStore((s) => s.actions);
  const close = () => {
    setLlmSettingsOpen(false);
  };
  return (
    <Modal open={open} onClose={close} title="AI explanations (Ollama)">
      {open && <SettingsForm onDone={close} />}
    </Modal>
  );
}

function SettingsForm({ onDone }: { onDone: () => void }) {
  const { llm, env } = useContainer();
  const stored = useLlmStore();
  const { configure } = stored.actions;
  const probe = useProbeOllama();
  const [baseUrl, setBaseUrl] = useState(stored.baseUrl || env.ollamaBaseUrl);
  const [model, setModel] = useState<string | null>(stored.model);
  const [tested, setTested] = useState(stored.status === 'ready' || stored.models.length > 0);

  const test = async () => {
    // Probe against the typed URL with the currently chosen model (or none: just list).
    configure({ baseUrl, model: null });
    const ok = await probe(baseUrl);
    setTested(ok);
    if (ok) {
      const models = useLlmStore.getState().models;
      const chosen =
        model && models.some((m) => m.name === model) ? model : pickDefaultModel(models);
      setModel(chosen);
    }
  };

  const save = async () => {
    llm.settings.save({ baseUrl, model });
    configure({ baseUrl, model });
    await probe(baseUrl);
    onDone();
  };

  const forget = () => {
    llm.settings.clear();
    configure({ baseUrl: env.ollamaBaseUrl, model: null });
    useLlmStore.setState({ status: 'unconfigured', models: [], error: null });
    onDone();
  };

  const field = 'rounded-md border border-white/10 bg-black/30 px-3 py-2 text-ink-100';
  return (
    <div className="flex flex-col gap-3 text-sm">
      <p className="text-ink-300">
        Explanations are written by a model running on <strong>your</strong> machine with{' '}
        <a className="underline" href="https://ollama.com" target="_blank" rel="noreferrer">
          Ollama
        </a>
        . The move, the position (FEN) and the engine evaluations are sent only to the URL below.
      </p>
      <label className="flex flex-col gap-1 text-ink-300">
        Ollama URL
        <input
          type="url"
          value={baseUrl}
          spellCheck={false}
          onChange={(e) => {
            setBaseUrl(e.target.value.trim());
            setTested(false);
          }}
          className={`${field} font-mono`}
          placeholder="http://localhost:11434"
        />
      </label>
      <div className="flex items-center gap-2">
        <button
          type="button"
          className="btn-ghost"
          disabled={stored.status === 'checking' || baseUrl === ''}
          onClick={() => void test()}
        >
          {stored.status === 'checking' ? 'Testing…' : 'Test connection'}
        </button>
        <span role="status" className="text-xs">
          {tested && stored.status !== 'error' && (
            <span className="text-classification-best">
              ✓ Connected · {stored.models.length} model{stored.models.length === 1 ? '' : 's'}
            </span>
          )}
        </span>
      </div>
      {stored.status === 'error' && stored.error && (
        <p role="alert" className="text-classification-blunder">
          {stored.error}
        </p>
      )}
      {tested && (
        <label className="flex flex-col gap-1 text-ink-300">
          Model
          {stored.models.length === 0 ? (
            <span className="text-ink-400">
              No model installed. Run for example <code>ollama pull llama3.2</code>, then test
              again.
            </span>
          ) : (
            <select
              value={model ?? ''}
              onChange={(e) => {
                setModel(e.target.value || null);
              }}
              className={field}
            >
              {stored.models.map((m) => (
                <option key={m.name} value={m.name}>
                  {m.name}
                  {m.parameterSize ? ` (${m.parameterSize})` : ''}
                </option>
              ))}
            </select>
          )}
        </label>
      )}
      <details className="text-xs text-ink-400">
        <summary className="cursor-pointer">Connection refused or blocked?</summary>
        <p className="mt-1">
          Start Ollama with <code>ollama serve</code>. When this page is not served through the
          bundled <code>/ollama</code> proxy, allow its origin:{' '}
          <code>OLLAMA_ORIGINS={window.location.origin} ollama serve</code>.
        </p>
      </details>
      <div className="flex justify-between gap-2">
        <button type="button" className="btn-ghost" onClick={forget}>
          Forget settings
        </button>
        <button
          type="button"
          className="btn-primary"
          disabled={!tested || model === null}
          onClick={() => void save()}
        >
          Save
        </button>
      </div>
    </div>
  );
}
