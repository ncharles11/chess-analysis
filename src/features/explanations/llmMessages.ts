import { ExplanationError, type LlmModel } from '@/application';
import type { LlmModelOption } from '@/state';

/** Preferred default models, best first: small instruct models that run on a laptop. */
const PREFERRED_MODEL_PREFIXES = [
  'llama3.2',
  'llama3.1',
  'qwen2.5',
  'qwen3',
  'mistral',
  'llama3',
  'gemma',
] as const;

/** First installed model matching the preference list, else the first one; null if none. */
export function pickDefaultModel(models: readonly LlmModelOption[]): string | null {
  for (const prefix of PREFERRED_MODEL_PREFIXES) {
    const match = models.find((m) => m.name.startsWith(prefix));
    if (match) return match.name;
  }
  return models[0]?.name ?? null;
}

export const toModelOptions = (models: readonly LlmModel[]): LlmModelOption[] =>
  models.map((m) => ({ name: m.name, parameterSize: m.parameterSize }));

export function explanationErrorMessage(error: unknown): string {
  if (error instanceof ExplanationError) return error.message;
  if (error instanceof Error) return error.message;
  return 'The local model could not answer.';
}
