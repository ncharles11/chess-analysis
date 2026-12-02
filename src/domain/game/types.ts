import type { Color, Fen, UciMove } from '../chess/types';

/** ECO code and name of an opening (lichess chess-openings naming, e.g. `C41` "Philidor Defense"). */
export interface Opening {
  readonly eco: string;
  readonly name: string;
}

/** The opening a game reached: its last NAMED book position before the game left theory. */
export interface DetectedOpening extends Opening {
  /** 0-based index of the ply that reached the named position. */
  readonly ply: number;
}

/** Where a game came from: a PGN paste/upload, a public API import, or moves played on the board. */
export type GameSource = 'pgn' | 'chesscom' | 'lichess' | 'manual';
/** PGN result token. `'*'` means the game is unfinished or the result is unknown. */
export type GameResult = '1-0' | '0-1' | '1/2-1/2' | '*';

/** A player as named in the PGN headers. `rating` and `title` are null when absent. */
export interface PlayerInfo {
  readonly name: string;
  readonly rating: number | null;
  readonly title: string | null;
}

/** One half-move as it was played. Built once at import time; immutable. */
export interface PlyRecord {
  /** 0-based ply index. Position index before the move = index, after = index + 1. */
  readonly index: number;
  /** Full-move number as shown in notation ("12." / "12..."). */
  readonly moveNumber: number;
  readonly color: Color;
  readonly san: string;
  readonly uci: UciMove;
  readonly fenBefore: Fen;
  readonly fenAfter: Fen;
  /** §3.1 legal_moves_count in fenBefore. */
  readonly legalMovesCount: number;
  /** Remaining clock after the move, from PGN [%clk] if present. */
  readonly clockMs: number | null;
}

/** An imported game: headers, players, result, starting position and the list of plies. */
export interface GameRecord {
  readonly id: string;
  readonly source: GameSource;
  readonly headers: Readonly<Record<string, string>>;
  readonly white: PlayerInfo;
  readonly black: PlayerInfo;
  readonly result: GameResult;
  readonly initialFen: Fen;
  readonly plies: readonly PlyRecord[];
}

/** positions[i] = FEN before ply i; positions[plies.length] = final position. */
export const gamePositions = (game: GameRecord): Fen[] => [
  game.initialFen,
  ...game.plies.map((p) => p.fenAfter),
];
