import type { CandidateMove, ClassificationInput } from '../classification/types';
import { DomainError } from '../common/errors';
import type { EngineLine, PositionEvaluation } from '../evaluation/types';
import { bestScoreOf, normalizeScore } from '../evaluation/winProbability';
import type { GameRecord } from '../game/types';

/** Raised when evaluations / book flags do not line up with the game's plies. */
export class AnalysisInputError extends DomainError {
  constructor(message: string) {
    super(message, 'INVALID_ANALYSIS_INPUT');
  }
}

const toCandidate = (line: EngineLine): CandidateMove => ({
  move: line.move,
  eval: normalizeScore(line.score, 'player-to-move'),
});

/**
 * Pure assembly of §3.1 inputs from N+1 position evaluations.
 *
 * For ply i (positions[i] → positions[i+1]):
 *   best1     = positions[i].lines[0]  normalised 'player-to-move'
 *   best2     = positions[i].lines[1]  normalised 'player-to-move' (null if absent)
 *   evalAfter = bestScoreOf(positions[i+1]) normalised 'opponent-to-move'
 *   isBookMove = bookFlags[i]; allPreviousInBook = bookFlags[0..i-1].every(Boolean)
 *
 * Only N+1 engine searches are needed for N plies (eval_after of ply i is the
 * search of position i+1). Trade-off documented in architecture.md §6.3 (D2).
 *
 * @throws AnalysisInputError when the array lengths do not match the game, or a
 *   position from which a move was played has no engine line.
 */
export function buildClassificationInputs(
  game: GameRecord,
  positions: readonly PositionEvaluation[],
  bookFlags: readonly boolean[],
): ClassificationInput[] {
  const plyCount = game.plies.length;
  if (positions.length !== plyCount + 1) {
    throw new AnalysisInputError(
      `Expected ${plyCount + 1} position evaluations for ${plyCount} plies, got ${positions.length}`,
    );
  }
  if (bookFlags.length !== plyCount) {
    throw new AnalysisInputError(`Expected ${plyCount} book flags, got ${bookFlags.length}`);
  }

  // Validate up front so the error names the offending ply, not a neighbour's eval_after.
  game.plies.forEach((ply, i) => {
    if (positions[i]?.lines[0] === undefined) {
      throw new AnalysisInputError(`No engine line for the position before ply ${i} (${ply.san})`);
    }
  });
  const finalPosition = positions[plyCount];
  if (finalPosition && finalPosition.terminal === null && finalPosition.lines.length === 0) {
    throw new AnalysisInputError('No engine line for the final position');
  }

  let allPreviousInBook = true;
  return game.plies.map((ply, i) => {
    const before = positions[i];
    const after = positions[i + 1];
    const best = before?.lines[0];
    if (!before || !after || !best) {
      throw new AnalysisInputError(`No engine line for the position before ply ${i} (${ply.san})`);
    }
    const second = before.lines[1];
    const isBookMove = bookFlags[i] ?? false;

    const input: ClassificationInput = {
      ply: ply.index,
      color: ply.color,
      fenBefore: ply.fenBefore,
      fenAfter: ply.fenAfter,
      movePlayed: ply.uci,
      legalMovesCount: ply.legalMovesCount,
      best1: toCandidate(best),
      best2: second ? toCandidate(second) : null,
      evalAfter: normalizeScore(bestScoreOf(after), 'opponent-to-move'),
      isBookMove,
      allPreviousInBook,
    };
    allPreviousInBook &&= isBookMove;
    return input;
  });
}
