/** Stockfish 19 WASM builds shipped by the `stockfish` package (see architecture.md §5.2). */
export const STOCKFISH_FLAVORS = ['lite-single', 'lite', 'single', 'full'] as const;
export type StockfishFlavor = (typeof STOCKFISH_FLAVORS)[number];

export interface AppEnv {
  readonly engineFlavor: StockfishFlavor;
  readonly engineDepth: number;
  readonly lichessApiBase: string;
  readonly chesscomApiBase: string;
  /** Accounts / history API: same-origin path (default `/api`) or absolute URL. */
  readonly apiBaseUrl: string;
  /** Default Ollama URL offered in the LLM settings (the user can change it). */
  readonly ollamaBaseUrl: string;
}

/** Thrown at startup; message lists variable NAMES only, never values. */
export class EnvConfigError extends Error {
  constructor(names: string[]) {
    super(`Invalid or missing environment variables: ${names.join(', ')} (see .env.example)`);
    this.name = 'EnvConfigError';
  }
}

export function loadEnv(
  raw: Record<string, string | boolean | undefined> = import.meta.env,
): AppEnv {
  const bad: string[] = [];
  const str = (name: string, fallback: string): string => {
    const v = raw[name];
    return typeof v === 'string' && v.length > 0 ? v : fallback;
  };

  const flavor = str('VITE_ENGINE_FLAVOR', 'lite-single');
  if (!(STOCKFISH_FLAVORS as readonly string[]).includes(flavor)) bad.push('VITE_ENGINE_FLAVOR');

  const depth = Number.parseInt(str('VITE_ENGINE_DEPTH', '16'), 10);
  if (!Number.isInteger(depth) || depth < 1 || depth > 40) bad.push('VITE_ENGINE_DEPTH');

  const url = (name: string, fallback: string): string => {
    const v = str(name, fallback);
    if (!URL.canParse(v)) bad.push(name);
    return v.replace(/\/+$/, '');
  };
  const lichessApiBase = url('VITE_LICHESS_API_BASE', 'https://lichess.org');
  const chesscomApiBase = url('VITE_CHESSCOM_API_BASE', 'https://api.chess.com');
  // Absolute URL or a same-origin path such as /api or /ollama (behind the nginx proxy).
  const urlOrPath = (name: string, fallback: string): string => {
    const v = str(name, fallback);
    if (!v.startsWith('/') && !URL.canParse(v)) bad.push(name);
    return v.length > 1 ? v.replace(/\/+$/, '') : v;
  };
  const apiBaseUrl = urlOrPath('VITE_API_BASE_URL', '/api');
  const ollamaBaseUrl = urlOrPath('VITE_OLLAMA_BASE_URL', 'http://localhost:11434');

  if (bad.length > 0) throw new EnvConfigError(bad);
  return {
    engineFlavor: flavor as StockfishFlavor,
    engineDepth: depth,
    lichessApiBase,
    chesscomApiBase,
    apiBaseUrl,
    ollamaBaseUrl,
  };
}
