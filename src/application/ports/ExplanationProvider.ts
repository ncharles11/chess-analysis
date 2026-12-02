/** Where the local LLM runs and which model to use (stored in the browser, no secret). */
export interface LlmConnection {
  /** Ollama base URL, absolute (`http://localhost:11434`) or same-origin (`/ollama`). */
  readonly baseUrl: string;
  readonly model: string;
}

/** A model installed in the LLM runtime. */
export interface LlmModel {
  readonly name: string;
  readonly sizeBytes: number | null;
  /** e.g. "3.2B", when reported. */
  readonly parameterSize: string | null;
  readonly family: string | null;
}

/** A chat prompt: system instructions + the user message with the move facts. */
export interface ExplanationPrompt {
  readonly system: string;
  readonly user: string;
}

/**
 * Why a request failed. The UI maps each code to an actionable message.
 *  - invalid-url:     the configured base URL cannot be used;
 *  - unreachable:     no response: runtime not running, wrong URL, or blocked by CORS (the
 *                     browser reports all three identically);
 *  - model-not-found: the runtime answered but does not have the model;
 *  - server:          the runtime answered with an error;
 *  - bad-response:    the response could not be read.
 * Cancellation rejects with a DOMException named AbortError instead.
 */
export type ExplanationErrorCode =
  'invalid-url' | 'unreachable' | 'model-not-found' | 'server' | 'bad-response';

export class ExplanationError extends Error {
  readonly code: ExplanationErrorCode;
  constructor(code: ExplanationErrorCode, message: string) {
    super(message);
    this.name = 'ExplanationError';
    this.code = code;
  }
}

export interface StreamOptions {
  readonly signal?: AbortSignal;
  /** Called with each text fragment as it is generated. */
  readonly onText: (fragment: string) => void;
}

/** Driven port (Phase 3): natural-language move explanations from a (local) LLM. */
export interface ExplanationProvider {
  listModels(baseUrl: string, options?: { signal?: AbortSignal }): Promise<LlmModel[]>;
  /** Streams the explanation through `onText`; resolves with the full text. */
  explain(
    connection: LlmConnection,
    prompt: ExplanationPrompt,
    options: StreamOptions,
  ): Promise<string>;
}

/** Persisted LLM settings. `model` is null until the user picks one. */
export interface LlmSettings {
  readonly baseUrl: string;
  readonly model: string | null;
}

/** Driven port: where the LLM settings are kept (browser storage). */
export interface LlmSettingsStore {
  load(): LlmSettings | null;
  save(settings: LlmSettings): void;
  clear(): void;
}
