/**
 * Stepping through a finished game's moves: the positions, the current step ("ply"), the
 * clocks at that step, and the ← → Home End keys. Used by the replay of a past game and by a
 * finished live game after "View board".
 *
 * ply = how many moves have been played on the board shown: 0 = the start position,
 * moves.length = the final position.
 */
import { Chess } from 'chess.js';
import { useEffect, useMemo, useState } from 'react';
import type { Color, PlayedMove } from '../api/types.ts';

const STARTING_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

/** The position before any move (index 0) and after each move (index n = after move n). */
export function positionsOf(moves: PlayedMove[], finalFen: string): string[] {
  if (moves.length === 0) return [finalFen];
  const chess = new Chess(STARTING_FEN);
  const fens = [chess.fen()];
  for (const move of moves) {
    try {
      chess.move({
        from: move.from,
        to: move.to,
        ...(move.promotion && { promotion: move.promotion }),
      });
    } catch {
      break; // never expected: the server only accepts legal moves
    }
    fens.push(chess.fen());
  }
  return fens;
}

/**
 * Both clocks at step `ply`: each side's time after its last move so far. At the final
 * position: the clocks when the game ended (the side to move kept thinking).
 */
export function clocksAt(
  moves: PlayedMove[],
  initialMs: number,
  final: Record<Color, number>,
  ply: number,
): Record<Color, number> {
  if (ply >= moves.length) return final;
  const clocks = { white: initialMs, black: initialMs };
  for (const move of moves.slice(0, ply)) clocks[move.color] = move.clockMsLeft;
  return clocks;
}

/**
 * The step shown and how to change it. Opens on the final position. The keys work only while
 * `enabled` (a live game uses the arrow keys for nothing else, but only after it ends).
 */
export function useReplay(moves: PlayedMove[], finalFen: string, enabled = true) {
  const positions = useMemo(() => positionsOf(moves, finalFen), [moves, finalFen]);
  const lastPly = positions.length - 1;
  // null = the final position (also once more moves arrive).
  const [chosen, setChosen] = useState<number | null>(null);
  const ply = chosen === null ? lastPly : Math.min(chosen, lastPly);

  const clamp = (to: number) => Math.max(0, Math.min(lastPly, to));
  const go = (to: number) => setChosen(clamp(to));

  // ← → Home End step through the moves.
  useEffect(() => {
    if (!enabled) return;
    function onKey(event: KeyboardEvent) {
      const keys: Record<string, (p: number) => number> = {
        ArrowLeft: (p) => p - 1,
        ArrowRight: (p) => p + 1,
        Home: () => 0,
        End: () => lastPly,
      };
      const step = keys[event.key];
      if (!step) return;
      event.preventDefault();
      setChosen((p) => Math.max(0, Math.min(lastPly, step(p ?? lastPly))));
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [enabled, lastPly]);

  const move = ply > 0 ? moves[ply - 1] : undefined;
  return {
    ply,
    lastPly,
    go,
    fen: positions[ply] ?? finalFen,
    /** The move that led to the position shown (highlighted on the board). */
    lastMove: move && { from: move.from, to: move.to },
  };
}
