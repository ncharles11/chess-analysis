import type { PositionEvaluation } from '@/domain';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const readFixture = (relative: string): string =>
  readFileSync(fileURLToPath(new URL(`../fixtures/${relative}`, import.meta.url)), 'utf8');

/** Metadata written by scripts/record-fixture.mjs next to the recorded evaluations. */
export interface EvaluationFixtureMeta {
  readonly engine: string;
  readonly package: string;
  readonly flavor: string;
  readonly depth: number;
  readonly multiPv: number;
  readonly game: string;
  readonly positions: number;
  readonly recordedAt: string;
}

export interface EvaluationFixture {
  readonly meta: EvaluationFixtureMeta;
  readonly evaluations: readonly PositionEvaluation[];
}

/** Reads a recorded-evaluation fixture (`tests/fixtures/evaluations/*.json`) and checks its shape. */
export function readEvaluationFixture(relative: string): EvaluationFixture {
  const parsed = JSON.parse(readFixture(relative)) as Partial<EvaluationFixture>;
  if (!parsed.meta || !Array.isArray(parsed.evaluations)) {
    throw new Error(
      `${relative}: expected { meta, evaluations } (re-record with npm run fixture:record)`,
    );
  }
  if (parsed.evaluations.length !== parsed.meta.positions) {
    throw new Error(`${relative}: meta.positions does not match the number of evaluations`);
  }
  return parsed as EvaluationFixture;
}
