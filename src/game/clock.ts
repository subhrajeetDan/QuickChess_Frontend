/**
 * Clock display helpers. The server sends the time left at the moment it sent the message
 * (`clock`, `firstMoveMsLeft`); the browser counts the running one down from when the message
 * arrived, and resets to the server's numbers on every new message.
 */
import { useEffect, useState } from 'react';
import type { Color, GameView } from '../api/types.ts';

/** performance.now(), refreshed every `intervalMs` while `active`. */
export function useNow(active: boolean, intervalMs = 100): number {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setNow(performance.now()), intervalMs);
    return () => clearInterval(timer);
  }, [active, intervalMs]);
  return now;
}

/**
 * Time passed since the state arrived. Never negative: `now` (from useNow) is refreshed only
 * every 100 ms, so right after a new state arrives it can be slightly older than `receivedAt`.
 */
function elapsed(receivedAt: number, now: number): number {
  return Math.max(0, now - receivedAt);
}

/** Time left for one side, as of `now`. */
export function clockMsLeft(game: GameView, color: Color, receivedAt: number, now: number): number {
  const stored = color === 'white' ? game.clock.whiteMs : game.clock.blackMs;
  if (game.clock.running !== color) return stored;
  return Math.max(0, stored - elapsed(receivedAt, now));
}

/** First-move countdown, as of `now`; undefined when it doesn't apply. */
export function firstMoveMsLeft(game: GameView, receivedAt: number, now: number) {
  if (game.firstMoveMsLeft === null || game.status !== 'active') return undefined;
  return Math.max(0, game.firstMoveMsLeft - elapsed(receivedAt, now));
}

/** A disconnected player's time left to come back, as of `now`; undefined if connected. */
export function disconnectMsLeft(game: GameView, color: Color, receivedAt: number, now: number) {
  const left = game.disconnectMsLeft[color];
  if (left === null || game.status !== 'active') return undefined;
  return Math.max(0, left - elapsed(receivedAt, now));
}

/** 600000 → "10:00"; under 10 s → "0:09.4". */
export function formatClock(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (ms < 10_000) return `0:0${seconds}.${Math.floor((ms % 1000) / 100)}`;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}
