/**
 * TEMPORARY (debugging/testing in development): this file and its calls in useGameSocket.ts
 * are to be removed later. See DECISIONS.md, Open items.
 *
 * WebSocket logs in the browser console (DevTools → Console), one line per event the socket
 * fires (open, message, close, error) and per message this page sends:
 *
 *   [ws] event: open
 *   [ws] send → auth              { type: 'auth', token: '[hidden]' }
 *   [ws] event: message ← game_state  { …the full message… }
 *   [ws] event: close 4401 Unknown or expired token
 *
 * On while developing (`npm run dev`). In a production build, turn on with
 * `localStorage.setItem('quickchess.wsLog', '1')` in the console and reload.
 * The login/guest token is never printed.
 */
import type { ClientMessage, ServerMessage } from '../api/types.ts';

const enabled = import.meta.env.DEV || localStorage.getItem('quickchess.wsLog') === '1';

const STYLE = {
  out: 'color:#f59e0b;font-weight:bold', // sent: amber
  in: 'color:#22c55e;font-weight:bold', // received: green
  error: 'color:#ef4444;font-weight:bold',
  info: 'color:#a8a29e;font-weight:bold',
};

export function logSent(message: ClientMessage) {
  if (!enabled) return;
  const shown = message.type === 'auth' ? { ...message, token: '[hidden]' } : message;
  console.log(`%c[ws] send → ${message.type}`, STYLE.out, shown);
}

export function logReceived(message: ServerMessage) {
  if (!enabled) return;
  console.log(
    `%c[ws] event: message ← ${message.type}`,
    message.type === 'error' ? STYLE.error : STYLE.in,
    message,
  );
}

export function logEvent(text: string, isError = false) {
  if (!enabled) return;
  console.log(`%c[ws] ${text}`, isError ? STYLE.error : STYLE.info);
}
