import {
  uciLineToSan,
  type Classification,
  type ClassificationReason,
  type NormalizedEval,
  type PlyAnalysis,
  type PositionEvaluation,
} from '@/domain';
import type {
  ExplanationPrompt,
  ExplanationProvider,
  LlmConnection,
  StreamOptions,
} from '../ports/ExplanationProvider';

/** Plies of the engine line quoted in the prompt: enough for the idea, short enough to read. */
const PV_PLIES = 8;
const CENTIPAWNS_PER_PAWN = 100;

/** Everything the LLM is told about one move. Built from the analysis, never from free text. */
export interface MoveExplanationFacts {
  readonly moveLabel: string;
  readonly side: 'White' | 'Black';
  readonly fenBefore: string;
  readonly playedSan: string;
  readonly classification: Classification;
  readonly reason: ClassificationReason;
  readonly bestMoveSan: string;
  readonly playedIsBest: boolean;
  readonly bestLineSan: readonly string[];
  readonly evalBefore: string;
  readonly evalAfter: string;
  readonly winBefore: number;
  readonly winAfter: number;
  readonly deltaWin: number;
  readonly secondBestGap: number | null;
}

/** Eval from the mover's point of view, in words a chess player reads: "+1.35", "mate in 3". */
export function describeEval(value: NormalizedEval): string {
  if (value.mateFor !== null) {
    return value.mateFor === 0
      ? 'checkmate delivered'
      : `forced mate in ${value.mateFor} for the mover`;
  }
  if (value.mateAgainst !== null) {
    return value.mateAgainst === 0
      ? 'the mover is checkmated'
      : `forced mate in ${value.mateAgainst} against the mover`;
  }
  const pawns = value.cp / CENTIPAWNS_PER_PAWN;
  return `${pawns >= 0 ? '+' : ''}${pawns.toFixed(2)} pawns for the mover`;
}

const round1 = (value: number): number => Math.round(value * 10) / 10;

export function buildMoveFacts(
  ply: PlyAnalysis,
  positionBefore: PositionEvaluation | undefined,
): MoveExplanationFacts {
  const { metrics } = ply.result;
  const pv = positionBefore?.lines[0]?.pv ?? [ply.input.best1.move];
  return {
    moveLabel: `${ply.ply.moveNumber}${ply.ply.color === 'w' ? '.' : '...'} ${ply.ply.san}`,
    side: ply.ply.color === 'w' ? 'White' : 'Black',
    fenBefore: ply.ply.fenBefore,
    playedSan: ply.ply.san,
    classification: ply.result.classification,
    reason: ply.result.reason,
    bestMoveSan: ply.bestMoveSan,
    playedIsBest: metrics.isBestMove,
    bestLineSan: uciLineToSan(ply.ply.fenBefore, pv, PV_PLIES),
    evalBefore: describeEval(ply.input.best1.eval),
    evalAfter: describeEval(ply.input.evalAfter),
    winBefore: round1(metrics.winBefore),
    winAfter: round1(metrics.winAfter),
    deltaWin: round1(metrics.deltaWin),
    secondBestGap: metrics.secondMoveGap === null ? null : round1(metrics.secondMoveGap),
  };
}

const SYSTEM_PROMPT = [
  'You are a chess coach explaining one move of a game that a chess engine has already analysed.',
  'The engine facts you are given are correct: do not contradict them and do not invent other evaluations.',
  'Explain in plain English, for a club player, WHY the move deserves its classification:',
  'the concrete idea, threat or tactic, what it allows or misses, and what the engine move achieves instead.',
  'Use standard algebraic notation for moves. Be concise: 3 to 5 sentences, no headings, no lists,',
  'no repetition of the raw numbers unless they help.',
].join(' ');

/** The prompt sent to the LLM: system instructions + the facts of the move. */
export function buildExplanationPrompt(facts: MoveExplanationFacts): ExplanationPrompt {
  const lines = [
    `Position before the move (FEN): ${facts.fenBefore}`,
    `${facts.side} played ${facts.moveLabel}.`,
    `Classification: ${facts.classification} (rule: ${facts.reason}).`,
    facts.playedIsBest
      ? `This was the engine's top choice.`
      : `Engine's best move instead: ${facts.bestMoveSan}.`,
    `Engine principal variation from the position: ${facts.bestLineSan.join(' ') || facts.bestMoveSan}.`,
    `Evaluation before the move (with best play): ${facts.evalBefore}; win chance ${facts.winBefore}%.`,
    `Evaluation after the move played: ${facts.evalAfter}; win chance ${facts.winAfter}%.`,
    `Win-chance loss caused by the move: ${facts.deltaWin} percentage points.`,
  ];
  if (facts.secondBestGap !== null && facts.classification === 'critical') {
    lines.push(
      `The second-best move was ${facts.secondBestGap} points worse: this was the only good move.`,
    );
  }
  lines.push(`Explain why ${facts.playedSan} is classified as "${facts.classification}".`);
  return { system: SYSTEM_PROMPT, user: lines.join('\n') };
}

export interface ExplainMoveDeps {
  readonly provider: ExplanationProvider;
}

/** Phase 3: streams an LLM explanation of one analysed move. */
export const createExplainMove =
  ({ provider }: ExplainMoveDeps) =>
  (
    connection: LlmConnection,
    ply: PlyAnalysis,
    positionBefore: PositionEvaluation | undefined,
    options: StreamOptions,
  ): Promise<string> =>
    provider.explain(
      connection,
      buildExplanationPrompt(buildMoveFacts(ply, positionBefore)),
      options,
    );
