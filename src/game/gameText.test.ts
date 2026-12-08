import { describe, expect, it } from 'vitest';
import { sampleGame } from '../test/helpers.tsx';
import {
  actionErrorText,
  isCheck,
  youAreInCheck,
  resultHeadline,
  resultReason,
  statusText,
} from './gameText.ts';

describe('resultReason (one short sentence; never who won)', () => {
  it('nothing before the end', () => {
    expect(resultReason(null, 'white')).toBe('');
  });

  it('the player who caused the ending is "You" or their color', () => {
    expect(resultReason({ winner: 'black', reason: 'no_first_move' }, 'black')).toBe(
      "White didn't make a move.",
    );
    expect(resultReason({ winner: 'black', reason: 'no_first_move' }, 'white')).toBe(
      "You didn't make a move.",
    );
    expect(resultReason({ winner: 'white', reason: 'resignation' }, 'white')).toBe(
      'Black resigned.',
    );
    expect(resultReason({ winner: 'white', reason: 'timeout' }, 'black')).toBe(
      'You ran out of time.',
    );
    expect(resultReason({ winner: 'white', reason: 'disconnected' }, 'white')).toBe(
      'Black left the game.',
    );
    expect(resultReason({ winner: 'white', reason: 'checkmate' }, 'black')).toBe('Checkmate.');
  });

  it('draws', () => {
    expect(resultReason({ winner: null, reason: 'draw_agreed' }, 'white')).toBe(
      'Both players agreed.',
    );
    expect(resultReason({ winner: null, reason: 'stalemate' }, 'white')).toBe(
      'Stalemate: no legal moves left.',
    );
    expect(resultReason({ winner: null, reason: 'timeout' }, 'black')).toBe(
      'Out of time, with no way left to checkmate.',
    );
  });
});

describe('statusText', () => {
  it('waiting, your move, their move', () => {
    expect(statusText(sampleGame({ status: 'waiting', black: null }), 'white')).toBe(
      'Waiting for an opponent. Send them the link.',
    );
    expect(statusText(sampleGame(), 'white')).toBe('Your move.');
    expect(statusText(sampleGame(), 'black')).toBe('White to move.');
  });

  it('check, for the side in check and for the other side', () => {
    const game = sampleGame({
      turn: 'black',
      moves: [{ color: 'white', from: 'f1', to: 'b5', san: 'Bb5+', clockMsLeft: 600_000 }],
    });
    expect(isCheck(game)).toBe(true);
    expect(statusText(game, 'black')).toBe('Check! Your king is attacked. Your move.');
    // The player who gave check gets no warning, just whose move it is.
    expect(statusText(game, 'white')).toBe('Black to move.');
    expect(youAreInCheck(game, 'black')).toBe(true);
    expect(youAreInCheck(game, 'white')).toBe(false);
  });

  it('checkmate is not shown as "check" (the game is over)', () => {
    const game = sampleGame({
      status: 'finished',
      result: { winner: 'black', reason: 'checkmate' },
      moves: [{ color: 'black', from: 'd8', to: 'h4', san: 'Qh4#', clockMsLeft: 600_000 }],
    });
    expect(isCheck(game)).toBe(false);
    expect(statusText(game, 'white')).toBe('You lost. Checkmate.');
  });
});

describe('game-over panel texts', () => {
  it('headline from your side', () => {
    expect(resultHeadline({ winner: 'white', reason: 'resignation' }, 'white')).toBe('You won');
    expect(resultHeadline({ winner: 'white', reason: 'resignation' }, 'black')).toBe('You lost');
    expect(resultHeadline({ winner: null, reason: 'stalemate' }, 'black')).toBe('Draw');
  });
});

describe('actionErrorText', () => {
  it('known codes in plain words, others keep the server message', () => {
    expect(actionErrorText('NOT_YOUR_TURN', 'x')).toBe("It's your opponent's turn.");
    expect(actionErrorText('ILLEGAL_MOVE', 'e2-e5 is not a legal move')).toBe(
      'e2-e5 is not a legal move',
    );
  });
});
