import type { AnalysisConfig } from '../config/analysisConfig';
import { computeMetrics } from './metrics';
import {
  bestRule,
  brilliantRule,
  criticalRule,
  mateEdgeCaseRule,
  theoryRule,
  thresholdRule,
} from './rules';
import type {
  ClassificationInput,
  ClassificationMetrics,
  ClassificationPipeline,
  ClassificationResult,
  NamedRule,
  TotalRule,
} from './types';

/**
 * §3.3 — THE order. First matching rule wins. Do not reorder without updating
 * the spec reference and `pipeline.test.ts` ("pipeline order matches §3.3").
 */
export const CLASSIFICATION_PIPELINE: ClassificationPipeline = [
  theoryRule,
  mateEdgeCaseRule,
  brilliantRule,
  criticalRule,
  bestRule,
  thresholdRule,
];

export interface ClassifiedMove extends ClassificationResult {
  readonly metrics: ClassificationMetrics;
  /** Name of the rule that decided — for debugging / explanations. */
  readonly decidedBy: string;
}

export function classifyMove(
  input: ClassificationInput,
  config: AnalysisConfig,
  pipeline: ClassificationPipeline = CLASSIFICATION_PIPELINE,
): ClassifiedMove {
  const metrics = computeMetrics(input);
  const ctx = { input, metrics, config };

  const partials = pipeline.slice(0, -1) as readonly NamedRule[];
  for (const rule of partials) {
    const result = rule.apply(ctx);
    if (result) return { ...result, metrics, decidedBy: rule.name };
  }
  const last = pipeline[pipeline.length - 1] as NamedRule<TotalRule>;
  return { ...last.apply(ctx), metrics, decidedBy: last.name };
}
