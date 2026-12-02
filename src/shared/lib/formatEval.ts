import type { Color, EngineScore, PositionEvaluation } from '@/domain';

const CENTIPAWNS_PER_PAWN = 100;

/** Result label when the side to move is checkmated. */
const matedLabel = (sideToMove: Color): string => (sideToMove === 'w' ? '0-1' : '1-0');
const DRAW_LABEL = '½-½';

/**
 * Eval bar / move list label from the WHITE perspective: "+1.4", "-0.3", "M3", "-M2", "0.0".
 * `score` is raw UCI (side-to-move POV); `sideToMove` flips it to White POV.
 * Checkmate (mate 0) shows "1-0" / "0-1".
 */
export function formatEval(score: EngineScore, sideToMove: Color): string {
  const sign = sideToMove === 'w' ? 1 : -1;

  if (score.kind === 'mate') {
    if (score.moves === 0) return matedLabel(sideToMove);
    const whiteMates = sign * score.moves > 0;
    return `${whiteMates ? '' : '-'}M${Math.abs(score.moves)}`;
  }

  const pawns = (sign * score.value) / CENTIPAWNS_PER_PAWN;
  const rounded = pawns.toFixed(1);
  // Avoid "-0.0" / "+0.0": anything that rounds to zero is shown as an even "0.0".
  if (Number(rounded) === 0) return '0.0';
  return pawns > 0 ? `+${rounded}` : rounded;
}

/** Label of an analysed position, terminal states included (stalemate → "½-½"). */
export function formatPositionEval(evaluation: PositionEvaluation, sideToMove: Color): string {
  if (evaluation.terminal === 'checkmate') return matedLabel(sideToMove);
  if (evaluation.terminal !== null) return DRAW_LABEL;
  const best = evaluation.lines[0];
  return best ? formatEval(best.score, sideToMove) : '…';
}
