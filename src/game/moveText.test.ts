import { describe, expect, it } from 'vitest';
import type { PlayedMove } from '../api/types.ts';
import { describeMoves } from './moveText.ts';

/** Moves written "e2e4", alternating White and Black (san is only used as a fallback). */
function moves(list: string[]): PlayedMove[] {
  return list.map((m, i) => ({
    color: i % 2 === 0 ? 'white' : 'black',
    from: m.slice(0, 2),
    to: m.slice(2, 4),
    san: `san-${m}`,
    clockMsLeft: 600_000,
  }));
}

describe('describeMoves', () => {
  it('piece, squares, captures', () => {
    expect(
      describeMoves(moves(['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5', 'a7a6', 'b5c6', 'd7c6'])),
    ).toEqual([
      'Pawn e2 to e4',
      'Pawn e7 to e5',
      'Knight g1 to f3',
      'Knight b8 to c6',
      'Bishop f1 to b5',
      'Pawn a7 to a6',
      'Bishop b5 takes knight on c6',
      'Pawn d7 takes bishop on c6',
    ]);
  });

  it('check and checkmate', () => {
    expect(describeMoves(moves(['f2f3', 'e7e5', 'g2g4', 'd8h4'])).at(-1)).toBe(
      'Queen d8 to h4, checkmate',
    );
    expect(describeMoves(moves(['e2e4', 'd7d5', 'f1b5'])).at(-1)).toBe('Bishop f1 to b5, check');
  });

  it('castling', () => {
    const list = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5', 'e1g1'];
    expect(describeMoves(moves(list)).at(-1)).toBe('Castles kingside (short)');
  });

  it('en passant', () => {
    expect(describeMoves(moves(['e2e4', 'a7a6', 'e4e5', 'd7d5', 'e5d6'])).at(-1)).toBe(
      'Pawn e5 takes pawn on d6 (en passant)',
    );
  });

  it('a move that cannot be replayed falls back to the notation', () => {
    expect(describeMoves(moves(['e2e5']))).toEqual(['san-e2e5']);
  });
});
