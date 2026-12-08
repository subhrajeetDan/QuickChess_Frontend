import { describe, expect, it } from 'vitest';
import { sampleGame } from '../test/helpers.tsx';
import { clockMsLeft, disconnectMsLeft, firstMoveMsLeft, formatClock } from './clock.ts';

describe('formatClock', () => {
  it.each([
    [600_000, '10:00'],
    [61_000, '1:01'],
    [10_000, '0:10'],
    [9_400, '0:09.4'],
    [0, '0:00.0'],
  ])('%i ms → %s', (ms, text) => {
    expect(formatClock(ms)).toBe(text);
  });
});

describe('counting down from the server numbers', () => {
  // The state arrived at t=1000 (performance.now()); "now" is later.
  const receivedAt = 1_000;

  it('only the running clock counts down, never below zero', () => {
    const game = sampleGame({ clock: { whiteMs: 5_000, blackMs: 9_000, running: 'white' } });

    expect(clockMsLeft(game, 'white', receivedAt, 3_000)).toBe(3_000);
    expect(clockMsLeft(game, 'black', receivedAt, 3_000)).toBe(9_000);
    expect(clockMsLeft(game, 'white', receivedAt, 99_000)).toBe(0);
  });

  it('a "now" slightly older than the arrival (the 100 ms refresh) never adds time', () => {
    const game = sampleGame({
      clock: { whiteMs: 5_000, blackMs: 9_000, running: 'white' },
      disconnectMsLeft: { white: null, black: 45_000 },
    });

    expect(clockMsLeft(game, 'white', receivedAt, receivedAt - 80)).toBe(5_000);
    expect(disconnectMsLeft(game, 'black', receivedAt, receivedAt - 80)).toBe(45_000);
  });

  it('countdowns only while the game is active', () => {
    const active = sampleGame({
      firstMoveMsLeft: 60_000,
      disconnectMsLeft: { white: null, black: 50_000 },
    });
    expect(firstMoveMsLeft(active, receivedAt, 11_000)).toBe(50_000);
    expect(disconnectMsLeft(active, 'black', receivedAt, 11_000)).toBe(40_000);
    expect(disconnectMsLeft(active, 'white', receivedAt, 11_000)).toBeUndefined();

    const finished = { ...active, status: 'finished' as const };
    expect(firstMoveMsLeft(finished, receivedAt, 11_000)).toBeUndefined();
    expect(disconnectMsLeft(finished, 'black', receivedAt, 11_000)).toBeUndefined();
  });
});
