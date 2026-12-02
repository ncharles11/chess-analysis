import { describe, expect, it, vi } from 'vitest';
import { ExplanationError } from '@/application';
import { OLLAMA_GENERATION_OPTIONS, OllamaExplanationProvider } from './OllamaExplanationProvider';

const ORIGIN = 'http://localhost:5173';
const CONNECTION = { baseUrl: 'http://localhost:11434', model: 'llama3.2:3b' };
const PROMPT = { system: 'sys', user: 'facts' };

/** A streamed body that delivers the given chunks (split anywhere, like a real network). */
function streamOf(chunks: readonly string[], { failAfter }: { failAfter?: number } = {}) {
  const encoder = new TextEncoder();
  let i = 0;
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      if (failAfter !== undefined && i === failAfter) {
        controller.error(new TypeError('network error'));
        return;
      }
      const chunk = chunks[i++];
      if (chunk === undefined) controller.close();
      else controller.enqueue(encoder.encode(chunk));
    },
  });
}

const ndjson = (...events: object[]) => events.map((e) => `${JSON.stringify(e)}\n`).join('');

function provider(respond: (url: string, init?: RequestInit) => Response | Promise<Response>) {
  const fetchFn = vi.fn((url: string, init?: RequestInit) => Promise.resolve(respond(url, init)));
  return { fetchFn, ollama: new OllamaExplanationProvider(fetchFn, ORIGIN) };
}

describe('OllamaExplanationProvider.explain', () => {
  it('posts a streaming chat request and emits fragments as lines complete', async () => {
    const body = ndjson(
      { message: { role: 'assistant', content: 'Black ' }, done: false },
      { message: { role: 'assistant', content: 'hangs the queen.' }, done: false },
      { message: { role: 'assistant', content: '' }, done: true, done_reason: 'stop' },
    );
    // Split mid-line to prove lines are re-assembled across chunks.
    const { fetchFn, ollama } = provider(
      () => new Response(streamOf([body.slice(0, 25), body.slice(25, 70), body.slice(70)])),
    );
    const fragments: string[] = [];
    const text = await ollama.explain(CONNECTION, PROMPT, { onText: (f) => fragments.push(f) });

    expect(text).toBe('Black hangs the queen.');
    expect(fragments).toEqual(['Black ', 'hangs the queen.']);
    const [url, init] = fetchFn.mock.calls[0]!;
    expect(url).toBe('http://localhost:11434/api/chat');
    expect(init).toMatchObject({
      method: 'POST',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    });
    expect(JSON.parse(init!.body as string)).toEqual({
      model: 'llama3.2:3b',
      stream: true,
      messages: [
        { role: 'system', content: 'sys' },
        { role: 'user', content: 'facts' },
      ],
      options: OLLAMA_GENERATION_OPTIONS,
    });
  });

  it('resolves a same-origin base URL such as /ollama against the page', async () => {
    const { fetchFn, ollama } = provider(
      () => new Response(streamOf([ndjson({ message: { content: 'x' }, done: true })])),
    );
    await ollama.explain({ ...CONNECTION, baseUrl: '/ollama' }, PROMPT, {
      onText: () => undefined,
    });
    expect(fetchFn.mock.calls[0]![0]).toBe(`${ORIGIN}/ollama/api/chat`);
  });

  it('maps a network failure (not running, or CORS) to "unreachable" with OLLAMA_ORIGINS advice', async () => {
    const { ollama } = provider(() => {
      throw new TypeError('Failed to fetch');
    });
    const error = await ollama
      .explain(CONNECTION, PROMPT, { onText: () => undefined })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ExplanationError);
    expect(error).toMatchObject({ code: 'unreachable' });
    expect((error as Error).message).toContain(`OLLAMA_ORIGINS=${ORIGIN}`);
  });

  it('maps a 404 on the model to "model-not-found"', async () => {
    const { ollama } = provider(() =>
      Response.json({ error: "model 'llama3.2:3b' not found" }, { status: 404 }),
    );
    await expect(
      ollama.explain(CONNECTION, PROMPT, { onText: () => undefined }),
    ).rejects.toMatchObject({
      code: 'model-not-found',
    });
  });

  it('maps a proxy without Ollama behind it (502) to "unreachable"', async () => {
    const { ollama } = provider(() => new Response('<html>Bad Gateway</html>', { status: 502 }));
    await expect(ollama.listModels('/ollama')).rejects.toMatchObject({ code: 'unreachable' });
  });

  it('surfaces an error event inside the stream', async () => {
    const { ollama } = provider(
      () =>
        new Response(
          streamOf([
            ndjson({ message: { content: 'par' }, done: false }, { error: 'out of memory' }),
          ]),
        ),
    );
    await expect(
      ollama.explain(CONNECTION, PROMPT, { onText: () => undefined }),
    ).rejects.toMatchObject({
      code: 'server',
      message: 'Ollama: out of memory',
    });
  });

  it('reports a connection lost mid-stream', async () => {
    const { ollama } = provider(
      () =>
        new Response(
          streamOf([ndjson({ message: { content: 'a' }, done: false })], { failAfter: 1 }),
        ),
    );
    await expect(
      ollama.explain(CONNECTION, PROMPT, { onText: () => undefined }),
    ).rejects.toMatchObject({
      code: 'unreachable',
    });
  });

  it('rejects with AbortError when cancelled, before or during the stream', async () => {
    const controller = new AbortController();
    controller.abort();
    const { ollama } = provider((_url, init) => {
      if (init?.signal?.aborted) throw new DOMException('aborted', 'AbortError');
      return new Response(streamOf([]));
    });
    await expect(
      ollama.explain(CONNECTION, PROMPT, { onText: () => undefined, signal: controller.signal }),
    ).rejects.toMatchObject({ name: 'AbortError' });

    const midway = new AbortController();
    const streaming = provider(
      () =>
        new Response(
          streamOf([
            ndjson({ message: { content: 'one ' }, done: false }),
            ndjson({ message: { content: 'two' }, done: false }),
          ]),
        ),
    ).ollama;
    await expect(
      streaming.explain(CONNECTION, PROMPT, {
        signal: midway.signal,
        onText: () => {
          midway.abort();
        },
      }),
    ).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('rejects invalid base URLs before any request', async () => {
    const { fetchFn, ollama } = provider(() => new Response());
    for (const baseUrl of ['', 'ftp://host', 'javascript:alert(1)']) {
      await expect(
        ollama.explain({ ...CONNECTION, baseUrl }, PROMPT, { onText: () => undefined }),
      ).rejects.toMatchObject({ code: 'invalid-url' });
    }
    expect(fetchFn).not.toHaveBeenCalled();
  });
});

describe('OllamaExplanationProvider.listModels', () => {
  it('lists installed models, sorted, with their size details', async () => {
    const { fetchFn, ollama } = provider(() =>
      Response.json({
        models: [
          {
            name: 'qwen2.5:7b',
            size: 4_700_000_000,
            details: { parameter_size: '7.6B', family: 'qwen2' },
          },
          {
            name: 'llama3.2:3b',
            size: 2_000_000_000,
            details: { parameter_size: '3.2B', family: 'llama' },
          },
          { bogus: true },
        ],
      }),
    );
    const models = await ollama.listModels('http://localhost:11434/');
    expect(fetchFn.mock.calls[0]![0]).toBe('http://localhost:11434/api/tags');
    expect(models).toEqual([
      { name: 'llama3.2:3b', sizeBytes: 2_000_000_000, parameterSize: '3.2B', family: 'llama' },
      { name: 'qwen2.5:7b', sizeBytes: 4_700_000_000, parameterSize: '7.6B', family: 'qwen2' },
    ]);
  });

  it('flags a non-Ollama answer as bad-response', async () => {
    const { ollama } = provider(() => Response.json({ hello: 'world' }));
    await expect(ollama.listModels('http://localhost:11434')).rejects.toMatchObject({
      code: 'bad-response',
    });
  });
});
