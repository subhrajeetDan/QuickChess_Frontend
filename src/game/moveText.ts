/**
 * Moves in plain English, e.g. "Knight g1 to f3", "Queen d1 takes pawn on f7, check".
 *
 * The server sends each move as from/to squares plus chess notation (SAN, e.g. "Qxf7+"). To say
 * which piece moved and what it captured, the game is replayed with chess.js from the start.
 */
import { Chess, type Move } from 'chess.js';
import type { PlayedMove } from '../api/types.ts';

const PIECE_NAMES: Record<string, string> = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
};

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** One move in plain English (from chess.js's full description of it). */
export function describeMove(move: Move): string {
  let text: string;
  if (move.isKingsideCastle()) text = 'Castles kingside (short)';
  else if (move.isQueensideCastle()) text = 'Castles queenside (long)';
  else {
    const piece = cap(PIECE_NAMES[move.piece]);
    text = move.captured
      ? `${piece} ${move.from} takes ${PIECE_NAMES[move.captured]} on ${move.to}`
      : `${piece} ${move.from} to ${move.to}`;
    if (move.isEnPassant()) text += ' (en passant)';
    if (move.promotion) text += `, becomes a ${PIECE_NAMES[move.promotion]}`;
  }
  if (move.san.endsWith('#')) text += ', checkmate';
  else if (move.san.endsWith('+')) text += ', check';
  return text;
}

/**
 * Every move of the game in plain English. Falls back to the chess notation if a move can't be
 * replayed (never expected: the moves come from the server, which checked them).
 */
export function describeMoves(moves: PlayedMove[]): string[] {
  const chess = new Chess();
  return moves.map((played) => {
    try {
      const move = chess.move({
        from: played.from,
        to: played.to,
        ...(played.promotion && { promotion: played.promotion }),
      });
      return describeMove(move);
    } catch {
      return played.san;
    }
  });
}
