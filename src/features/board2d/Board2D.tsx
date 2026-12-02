import type { CSSProperties } from 'react';
import { Chessboard, type Arrow } from 'react-chessboard';
import { sideToMove } from '@/domain';
import { useAnalysisStore } from '@/state';
import { selectCurrentFen, selectLastPly, selectLastPlyAnalysis } from '@/state/selectors';
import { ClassificationBadge } from '@/shared/ui/ClassificationBadge';
import { CLASSIFICATION_STYLES } from '@/shared/theme/classificationStyles';
import { useManualMove } from './useManualMove';

/** Alpha suffix of the last-move tint (≈ 40 % over the square colour). */
const LAST_MOVE_TINT_ALPHA = '66';
const NEUTRAL_LAST_MOVE_TINT = 'rgba(255,255,255,0.16)';
const BEST_MOVE_ARROW_COLOR = '#81B64Ccc';

/**
 * 2D tactical board (§2.4): current position, last-move highlight tinted with the
 * classification colour, badge on the destination square, best-move arrow.
 * Pieces can be dragged in manual games and on the empty-state board (§2.1 manual entry).
 */
export function Board2D() {
  const fen = useAnalysisStore(selectCurrentFen);
  const orientation = useAnalysisStore((s) => s.orientation);
  const lastPly = useAnalysisStore(selectLastPly);
  const lastAnalysis = useAnalysisStore(selectLastPlyAnalysis);
  const showArrow = useAnalysisStore((s) => s.showBestMoveArrow);
  const bestLine = useAnalysisStore((s) => s.analysis?.positions[s.cursor]?.lines[0]);
  const { canPlay, playMove } = useManualMove();

  const destination = lastPly?.uci.slice(2, 4);
  const classification = lastAnalysis?.result.classification;
  const tint = classification
    ? `${CLASSIFICATION_STYLES[classification].color}${LAST_MOVE_TINT_ALPHA}`
    : NEUTRAL_LAST_MOVE_TINT;

  const squareStyles: Record<string, CSSProperties> = lastPly
    ? {
        [lastPly.uci.slice(0, 2)]: { backgroundColor: tint },
        [lastPly.uci.slice(2, 4)]: { backgroundColor: tint },
      }
    : {};

  const arrows: Arrow[] =
    showArrow && bestLine
      ? [
          {
            startSquare: bestLine.move.slice(0, 2),
            endSquare: bestLine.move.slice(2, 4),
            color: BEST_MOVE_ARROW_COLOR,
          },
        ]
      : [];

  const toMove = sideToMove(fen);

  return (
    <div className="relative aspect-square w-full overflow-hidden rounded-xl shadow-2xl">
      <Chessboard
        options={{
          id: 'analysis-board-2d',
          position: fen,
          boardOrientation: orientation,
          allowDragging: canPlay,
          // react-chessboard piece codes are "wP", "bK", …: only the side to move may be dragged.
          canDragPiece: ({ piece }) => canPlay && piece.pieceType.startsWith(toMove),
          onPieceDrop: ({ sourceSquare, targetSquare }) =>
            targetSquare !== null && playMove(sourceSquare, targetSquare),
          squareStyles,
          arrows,
          darkSquareStyle: { backgroundColor: '#3b4252' },
          lightSquareStyle: { backgroundColor: '#8b95a7' },
          // react-chessboard applies `squareStyles` only in its DEFAULT square renderer:
          // a custom renderer must apply them itself, or the last-move tint disappears.
          squareRenderer: ({ square, children }) => (
            <div className="relative h-full w-full" style={squareStyles[square]}>
              {children}
              {classification && square === destination && (
                <span className="pointer-events-none absolute -right-1 -top-1 z-10">
                  <ClassificationBadge classification={classification} size={22} />
                </span>
              )}
            </div>
          ),
        }}
      />
    </div>
  );
}
