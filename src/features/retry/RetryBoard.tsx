import type { CSSProperties } from 'react';
import { Chessboard, type Arrow } from 'react-chessboard';
import { applyUciMove, isPromotionMove } from '@/domain';
import { useRetryStore } from '@/state';
import { useRetryAttempt } from './useRetryAttempt';

const HINT_STYLE: CSSProperties = { boxShadow: 'inset 0 0 0 4px rgba(92,139,176,0.95)' };
const MISTAKE_STYLE: CSSProperties = { backgroundColor: 'rgba(202,52,49,0.35)' };
const SOLVED_STYLE: CSSProperties = { backgroundColor: 'rgba(129,182,76,0.45)' };
const ANSWER_ARROW = '#81B64Ccc';
const AUTO_PROMOTION = 'q';

/**
 * Retry board (§2.4): the position BEFORE the mistake, seen from the retrying side. The user
 * drags a move and the engine judges it. The hint outlines the piece to move; "show answer"
 * draws the engine move. The squares of the original mistake stay tinted until it is solved.
 */
export function RetryBoard() {
  const item = useRetryStore((s) => s.items.at(s.index));
  const phase = useRetryStore((s) => s.phase);
  const hintLevel = useRetryStore((s) => s.hintLevel);
  const lastAttempt = useRetryStore((s) => s.attempts.at(-1));
  const submit = useRetryAttempt();
  if (!item) return null;

  const canMove = phase === 'playing';
  const solved = phase === 'solved' && lastAttempt?.accepted === true;
  const showAnswer = phase === 'revealed' || solved;
  const bestFrom = item.bestMoveUci.slice(0, 2);
  const bestTo = item.bestMoveUci.slice(2, 4);

  const squareStyles: Record<string, CSSProperties> = {};
  if (solved) {
    squareStyles[lastAttempt.uci.slice(0, 2)] = SOLVED_STYLE;
    squareStyles[lastAttempt.uci.slice(2, 4)] = SOLVED_STYLE;
  } else if (!showAnswer) {
    squareStyles[item.playedUci.slice(0, 2)] = MISTAKE_STYLE;
    squareStyles[item.playedUci.slice(2, 4)] = MISTAKE_STYLE;
    if (hintLevel >= 1) squareStyles[bestFrom] = { ...squareStyles[bestFrom], ...HINT_STYLE };
  }
  const arrows: Arrow[] =
    phase === 'revealed' ? [{ startSquare: bestFrom, endSquare: bestTo, color: ANSWER_ARROW }] : [];
  // After an accepted move, show the position it reached.
  const position = solved
    ? (applyUciMove(item.fenBefore, lastAttempt.uci)?.fenAfter ?? item.fenBefore)
    : item.fenBefore;

  return (
    <div className="relative aspect-square w-full overflow-hidden rounded-xl shadow-2xl ring-2 ring-accent/40">
      <Chessboard
        options={{
          id: 'retry-board',
          position,
          boardOrientation: item.color === 'w' ? 'white' : 'black',
          allowDragging: canMove,
          canDragPiece: ({ piece }) => canMove && piece.pieceType.startsWith(item.color),
          onPieceDrop: ({ sourceSquare, targetSquare }) => {
            if (!targetSquare || !canMove) return false;
            const promotion = isPromotionMove(item.fenBefore, sourceSquare, targetSquare)
              ? AUTO_PROMOTION
              : '';
            const uci = `${sourceSquare}${targetSquare}${promotion}`;
            if (!applyUciMove(item.fenBefore, uci)) return false;
            void submit(uci);
            return true;
          },
          squareStyles,
          arrows,
          darkSquareStyle: { backgroundColor: '#3b4252' },
          lightSquareStyle: { backgroundColor: '#8b95a7' },
          // Custom renderer: react-chessboard only applies squareStyles in its default one.
          squareRenderer: ({ square, children }) => (
            <div className="relative h-full w-full" style={squareStyles[square]}>
              {children}
            </div>
          ),
        }}
      />
      {phase === 'evaluating' && (
        <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center">
          <span className="glass-hud px-3 py-1 text-xs text-ink-200" role="status">
            Stockfish is checking your move…
          </span>
        </div>
      )}
    </div>
  );
}
