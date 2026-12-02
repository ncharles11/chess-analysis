import { Chess, DEFAULT_POSITION } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { trackPieces, type TrackablePly, type TrackedPiece } from './pieceTracking';

/** Plays SAN moves from a FEN and returns the plies in the shape trackPieces needs. */
function plies(fen: string, sans: string[]): TrackablePly[] {
  const chess = new Chess(fen);
  return sans.map((san) => {
    const fenBefore = chess.fen();
    const move = chess.move(san);
    return { fenBefore, uci: move.lan };
  });
}

const bySquare = (frame: readonly TrackedPiece[]) =>
  Object.fromEntries(frame.map((p) => [p.square, `${p.color}${p.type}`]));

const boardOf = (fen: string) =>
  Object.fromEntries(
    new Chess(fen)
      .board()
      .flat()
      .filter((c) => c !== null)
      .map((c) => [c.square, `${c.color}${c.type}`]),
  );

describe('trackPieces', () => {
  it('returns plies + 1 frames whose pieces always match the real board (Opera Game)', () => {
    const sans =
      'e4 e5 Nf3 d6 d4 Bg4 dxe5 Bxf3 Qxf3 dxe5 Bc4 Nf6 Qb3 Qe7 Nc3 c6 Bg5 b5 Nxb5 cxb5 Bxb5+ Nbd7 O-O-O Rd8 Rxd7 Rxd7 Rd1 Qe6 Bxd7+ Nxd7 Qb8+ Nxb8 Rd8#'.split(
        ' ',
      );
    const game = plies(DEFAULT_POSITION, sans);
    const frames = trackPieces(DEFAULT_POSITION, game);
    expect(frames).toHaveLength(sans.length + 1);
    const chess = new Chess();
    frames.forEach((frame, i) => {
      if (i > 0) chess.move(sans[i - 1]!);
      expect(bySquare(frame)).toEqual(boardOf(chess.fen()));
    });
  });

  it('keeps ids stable across moves and removes captured pieces', () => {
    const frames = trackPieces(DEFAULT_POSITION, plies(DEFAULT_POSITION, ['e4', 'd5', 'exd5']));
    const pawn = (f: number) => frames[f]!.find((p) => p.id === 'w-p-e2');
    expect(pawn(0)?.square).toBe('e2');
    expect(pawn(1)?.square).toBe('e4');
    expect(pawn(3)?.square).toBe('d5');
    expect(frames[3]!.some((p) => p.id === 'b-p-d7')).toBe(false);
    expect(frames[3]).toHaveLength(31);
  });

  it('moves the rook when castling (both sides)', () => {
    const fen = 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1';
    const frames = trackPieces(fen, plies(fen, ['O-O', 'O-O-O']));
    const at = (f: number, id: string) => frames[f]!.find((p) => p.id === id)?.square;
    expect([at(1, 'w-k-e1'), at(1, 'w-r-h1')]).toEqual(['g1', 'f1']);
    expect([at(2, 'b-k-e8'), at(2, 'b-r-a8')]).toEqual(['c8', 'd8']);
  });

  it('removes the pawn captured en passant', () => {
    const fen = '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 2';
    const frames = trackPieces(fen, plies(fen, ['exd6']));
    expect(frames[1]!.some((p) => p.square === 'd5')).toBe(false);
    expect(frames[1]!.find((p) => p.id === 'w-p-e5')?.square).toBe('d6');
  });

  it('promotion changes the type but keeps the id', () => {
    const fen = '4k3/1P6/8/8/8/8/8/4K3 w - - 0 1';
    const frames = trackPieces(fen, plies(fen, ['b8=Q+']));
    expect(frames[1]!.find((p) => p.id === 'w-p-b7')).toMatchObject({ type: 'q', square: 'b8' });
  });

  it('throws on an illegal ply', () => {
    expect(() =>
      trackPieces(DEFAULT_POSITION, [{ fenBefore: DEFAULT_POSITION, uci: 'e2e5' }]),
    ).toThrow(/Illegal move e2e5/);
  });
});
