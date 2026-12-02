import {
  ExplanationError,
  type ExplanationPrompt,
  type ExplanationProvider,
  type LlmConnection,
  type LlmModel,
  type StreamOptions,
} from '@/application';
import type { FetchFn } from '../game-sources/http';

/**
 * Generation options: a low temperature keeps the explanation close to the engine facts;
 * the token cap bounds a 3–5 sentence answer (and a runaway model).
 */
export const OLLAMA_GENERATION_OPTIONS = { temperature: 0.3, num_predict: 400 } as const;

const PROXY_UNAVAILABLE: ReadonlySet<number> = new Set([502, 503, 504]);
const HTTP_NOT_FOUND = 404;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isAbortError = (error: unknown): boolean =>
  error instanceof DOMException && error.name === 'AbortError';

const abortError = (): DOMException =>
  new DOMException('The explanation was cancelled', 'AbortError');

/**
 * `ExplanationProvider` for a local Ollama server (https://github.com/ollama/ollama/blob/main/docs/api.md):
 *  - `GET  {base}/api/tags` lists the installed models;
 *  - `POST {base}/api/chat` with `stream: true` answers NDJSON, one JSON object per line
 *    (`{ message: { content }, done }`, or `{ error }`).
 * The browser calls Ollama directly (it must allow this origin through OLLAMA_ORIGINS) or
 * through the same-origin `/ollama` proxy of the Docker deployment. Nothing goes to our backend.
 */
export class OllamaExplanationProvider implements ExplanationProvider {
  private readonly fetchFn: FetchFn;
  /** Origin used to resolve a relative base URL such as `/ollama`. */
  private readonly pageOrigin: string;

  constructor(
    fetchFn: FetchFn = (input, init) => fetch(input, init),
    pageOrigin: string = typeof location === 'undefined' ? 'http://localhost' : location.origin,
  ) {
    this.fetchFn = fetchFn;
    this.pageOrigin = pageOrigin;
  }

  async listModels(baseUrl: string, options: { signal?: AbortSignal } = {}): Promise<LlmModel[]> {
    const response = await this.send(
      this.endpoint(baseUrl, 'api/tags'),
      { method: 'GET' },
      baseUrl,
      options.signal,
    );
    if (!response.ok) throw await this.httpError(response, null);
    const payload = await this.readJson(response);
    if (!isRecord(payload) || !Array.isArray(payload['models'])) {
      throw new ExplanationError('bad-response', 'Ollama sent an unexpected model list');
    }
    return payload['models']
      .filter(isRecord)
      .map((model): LlmModel | null => {
        const name = typeof model['name'] === 'string' ? model['name'] : null;
        if (!name) return null;
        const details = isRecord(model['details']) ? model['details'] : {};
        return {
          name,
          sizeBytes: typeof model['size'] === 'number' ? model['size'] : null,
          parameterSize:
            typeof details['parameter_size'] === 'string' ? details['parameter_size'] : null,
          family: typeof details['family'] === 'string' ? details['family'] : null,
        };
      })
      .filter((model): model is LlmModel => model !== null)
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  async explain(
    connection: LlmConnection,
    prompt: ExplanationPrompt,
    { signal, onText }: StreamOptions,
  ): Promise<string> {
    const response = await this.send(
      this.endpoint(connection.baseUrl, 'api/chat'),
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: connection.model,
          stream: true,
          messages: [
            { role: 'system', content: prompt.system },
            { role: 'user', content: prompt.user },
          ],
          options: OLLAMA_GENERATION_OPTIONS,
        }),
      },
      connection.baseUrl,
      signal,
    );
    if (!response.ok) throw await this.httpError(response, connection.model);
    if (!response.body) throw new ExplanationError('bad-response', 'Ollama sent an empty response');
    return this.readStream(response.body, onText, signal);
  }

  /** Reads NDJSON chunks, emitting each content fragment as soon as its line is complete. */
  private async readStream(
    body: ReadableStream<Uint8Array>,
    onText: (fragment: string) => void,
    signal: AbortSignal | undefined,
  ): Promise<string> {
    const reader = body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let text = '';
    const stream = { done: false };
    const handleLine = (line: string) => {
      if (line.trim() === '') return;
      let event: unknown;
      try {
        event = JSON.parse(line);
      } catch {
        throw new ExplanationError('bad-response', 'Ollama sent a malformed stream');
      }
      if (!isRecord(event)) return;
      if (typeof event['error'] === 'string') {
        throw new ExplanationError('server', `Ollama: ${event['error']}`);
      }
      const message = isRecord(event['message']) ? event['message'] : null;
      const fragment = message && typeof message['content'] === 'string' ? message['content'] : '';
      if (fragment) {
        text += fragment;
        onText(fragment);
      }
      if (event['done'] === true) stream.done = true;
    };
    try {
      while (!stream.done) {
        if (signal?.aborted) throw abortError();
        let chunk: ReadableStreamReadResult<Uint8Array>;
        try {
          chunk = await reader.read();
        } catch (error) {
          if (signal?.aborted || isAbortError(error)) throw abortError();
          throw new ExplanationError('unreachable', 'The connection to Ollama was lost mid-answer');
        }
        if (chunk.done) break;
        buffer += decoder.decode(chunk.value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        for (const line of lines) handleLine(line);
      }
      if (!stream.done) handleLine(buffer + decoder.decode());
      if (!stream.done && text === '')
        throw new ExplanationError('bad-response', 'Ollama ended the answer early');
      return text;
    } finally {
      reader.releaseLock();
      if (!stream.done) void body.cancel().catch(() => undefined);
    }
  }

  private endpoint(baseUrl: string, path: string): string {
    const trimmed = baseUrl.trim();
    if (!trimmed || !URL.canParse(trimmed, this.pageOrigin)) {
      throw new ExplanationError('invalid-url', `"${baseUrl}" is not a valid Ollama URL`);
    }
    const base = new URL(trimmed.endsWith('/') ? trimmed : `${trimmed}/`, this.pageOrigin);
    if (base.protocol !== 'http:' && base.protocol !== 'https:') {
      throw new ExplanationError(
        'invalid-url',
        'The Ollama URL must start with http:// or https://',
      );
    }
    return new URL(path, base).toString();
  }

  private async send(
    url: string,
    init: RequestInit,
    baseUrl: string,
    signal: AbortSignal | undefined,
  ): Promise<Response> {
    try {
      // No cookies or referrer: the LLM runtime needs neither.
      return await this.fetchFn(url, {
        ...init,
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        cache: 'no-store',
        ...(signal ? { signal } : {}),
      });
    } catch (error) {
      if (isAbortError(error) || signal?.aborted) throw abortError();
      // The browser reports "not running", "wrong URL" and "blocked by CORS" identically.
      throw new ExplanationError(
        'unreachable',
        `Could not reach Ollama at ${baseUrl}. Start it with "ollama serve", check the URL, and allow this site with OLLAMA_ORIGINS=${this.pageOrigin}.`,
      );
    }
  }

  private async readJson(response: Response): Promise<unknown> {
    try {
      return (await response.json()) as unknown;
    } catch {
      return null;
    }
  }

  private async httpError(response: Response, model: string | null): Promise<ExplanationError> {
    const payload = await this.readJson(response);
    const detail =
      isRecord(payload) && typeof payload['error'] === 'string' ? payload['error'] : null;
    if (
      response.status === HTTP_NOT_FOUND &&
      model !== null &&
      (detail === null || /model/i.test(detail))
    ) {
      return new ExplanationError(
        'model-not-found',
        `Ollama has no model "${model}". Install it with "ollama pull ${model}" or pick another one.`,
      );
    }
    // A reverse proxy (the bundled nginx /ollama route, the Vite dev proxy) answers 502/503/504
    // when Ollama itself is not running behind it.
    if (detail === null && PROXY_UNAVAILABLE.has(response.status)) {
      return new ExplanationError(
        'unreachable',
        `No Ollama answered behind the proxy (HTTP ${response.status}). Start Ollama (docker compose --profile llm up -d, or "ollama serve") and try again.`,
      );
    }
    return new ExplanationError(
      'server',
      `Ollama answered with HTTP ${response.status}${detail ? `: ${detail}` : ''}`,
    );
  }
}
