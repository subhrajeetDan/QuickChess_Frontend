/** Sentences shown to the player about the game's state and result. */
import type { Color, GameResult, GameView } from '../api/types.ts';

const colorName = (color: Color) => (color === 'white' ? 'White' : 'Black');

/**
 * Why the game ended, in one short plain sentence: "White didn't make a move.", "You
 * resigned.", "Checkmate.". It never says who won: the headline ("You won" / "You lost" /
 * "Draw") or the Win/Loss badge already does. The player who caused the ending is "You" or
 * their color.
 */
export function resultReason(result: GameResult | null, yourColor: Color): string {
  if (!result) return '';
  const loser: Color | null =
    result.winner === null ? null : result.winner === 'white' ? 'black' : 'white';
  const who = loser === null ? '' : loser === yourColor ? 'You' : colorName(loser);
  switch (result.reason) {
    case 'checkmate':
      return 'Checkmate.';
    case 'resignation':
      return `${who} resigned.`;
    case 'timeout':
      return loser ? `${who} ran out of time.` : 'Out of time, with no way left to checkmate.';
    case 'no_first_move':
      return `${who} didn't make a move.`;
    case 'disconnected':
      return `${who} left the game.`;
    case 'stalemate':
      return 'Stalemate: no legal moves left.';
    case 'insufficient_material':
      return 'Not enough pieces left to checkmate.';
    case 'threefold_repetition':
      return 'The same position came up three times.';
    case 'fifty_move_rule':
      return '50 moves without a capture or a pawn move.';
    case 'draw_agreed':
      return 'Both players agreed.';
  }
}

/** True if the last move gave check (its SAN ends with "+"; "#" is checkmate). */
export function isCheck(game: GameView): boolean {
  return game.status === 'active' && (game.moves.at(-1)?.san.endsWith('+') ?? false);
}

/** True if your king is in check (the opponent's last move gave check; it's your move). */
export function youAreInCheck(game: GameView, yourColor: Color): boolean {
  return isCheck(game) && game.turn === yourColor;
}

/** The line above the board. */
export function statusText(game: GameView, yourColor: Color): string {
  if (game.status === 'waiting') return 'Waiting for an opponent. Send them the link.';
  if (game.status === 'finished' && game.result) {
    return `${resultHeadline(game.result, yourColor)}. ${resultReason(game.result, yourColor)}`;
  }
  if (youAreInCheck(game, yourColor)) return 'Check! Your king is attacked. Your move.';
  // The player who gave check just sees whose move it is: the warning is for the one in check.
  return game.turn === yourColor ? 'Your move.' : `${colorName(game.turn)} to move.`;
}

/** Headline of the game-over panel: "You won", "You lost", "Draw", … */
export function resultHeadline(result: GameResult, yourColor: Color): string {
  if (result.winner === null) return 'Draw';
  return result.winner === yourColor ? 'You won' : 'You lost';
}

/** Error codes from the server, in plain words (others show the server's message). */
export function actionErrorText(code: string, fallback: string): string {
  switch (code) {
    case 'NOT_YOUR_TURN':
      return "It's your opponent's turn.";
    case 'GAME_OVER':
      return 'The game is over.';
    case 'GAME_NOT_ACTIVE':
      return 'The game has not started yet: waiting for an opponent.';
    case 'GAME_NOT_FOUND':
      return 'This game is no longer live (the rematch time is over).';
    default:
      return fallback;
  }
}
