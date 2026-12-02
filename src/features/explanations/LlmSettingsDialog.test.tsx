import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ExplanationError, type LlmSettings, type LlmSettingsStore } from '@/application';
import { ContainerProvider, type AppContainer } from '@/di';
import { useLlmStore, useUiStore } from '@/state';
import { pickDefaultModel } from './llmMessages';
import { LlmSettingsDialog } from './LlmSettingsDialog';

function memorySettings(): LlmSettingsStore & { saved: LlmSettings | null } {
  return {
    saved: null,
    load() {
      return this.saved;
    },
    save(settings) {
      this.saved = settings;
    },
    clear() {
      this.saved = null;
    },
  };
}

function renderDialog(listModels: AppContainer['llm']['listModels']) {
  const settings = memorySettings();
  const container = {
    env: { ollamaBaseUrl: 'http://localhost:11434' },
    llm: { settings, listModels },
  } as unknown as AppContainer;
  useLlmStore.getState().actions.configure({ baseUrl: 'http://localhost:11434', model: null });
  useUiStore.getState().actions.setLlmSettingsOpen(true);
  render(
    <ContainerProvider container={container}>
      <LlmSettingsDialog />
    </ContainerProvider>,
  );
  return settings;
}

const model = (name: string) => ({ name, sizeBytes: 1, parameterSize: '3B', family: null });

describe('<LlmSettingsDialog>', () => {
  afterEach(() => {
    cleanup();
    useUiStore.getState().actions.setLlmSettingsOpen(false);
    useLlmStore.setState({ status: 'unconfigured', models: [], error: null, model: null });
  });

  it('tests the connection, preselects an instruct model and saves the settings', async () => {
    const listModels = vi.fn(() =>
      Promise.resolve([model('codellama:7b'), model('llama3.2:3b'), model('mistral:7b')]),
    );
    const settings = renderDialog(listModels);
    fireEvent.click(screen.getByRole('button', { name: 'Test connection' }));
    expect(await screen.findByText(/Connected · 3 models/)).toBeTruthy();
    expect(screen.getByRole<HTMLSelectElement>('combobox').value).toBe('llama3.2:3b');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(useLlmStore.getState().status).toBe('ready');
    });
    expect(settings.saved).toEqual({ baseUrl: 'http://localhost:11434', model: 'llama3.2:3b' });
  });

  it('shows why Ollama could not be reached and keeps Save disabled', async () => {
    renderDialog(() =>
      Promise.reject(new ExplanationError('unreachable', 'Could not reach Ollama (CORS?)')),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Test connection' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Could not reach Ollama');
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Save' }).disabled).toBe(true);
  });
});

describe('pickDefaultModel', () => {
  it('prefers small instruct families, then falls back to the first model', () => {
    const opt = (name: string) => ({ name, parameterSize: null });
    expect(pickDefaultModel([opt('phi3'), opt('qwen2.5:7b'), opt('mistral')])).toBe('qwen2.5:7b');
    expect(pickDefaultModel([opt('phi3'), opt('deepseek')])).toBe('phi3');
    expect(pickDefaultModel([])).toBeNull();
  });
});
