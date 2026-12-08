/**
 * Test helpers: a fake backend (fetch), a fake WebSocket, sample data, and rendering the whole
 * app at a given address. No real server is involved.
 */
import { render } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { vi } from 'vitest';
import App from '../App.tsx';
import type { ClientMessage, GameView, ServerMessage, User } from '../api/types.ts';
import { SessionProvider } from '../session/SessionProvider.tsx';

// ── Fake backend ─────────────────────────────────────────────────────────────

export interface FakeResponse {
  status: number;
  body?: unknown;
}

/** A request the app made: method, path (without /api) and JSON body. */
export interface SentRequest {
  method: string;
  path: string;
  body: unknown;
  token: string | undefined;
}

type Handler = (request: SentRequest) => FakeResponse | undefined;

/**
 * Replace fetch. `handler` answers each request (undefined → 404). Returns the list of requests
 * made, for checking what was sent.
 */
export function fakeBackend(handler: Handler): SentRequest[] {
  const requests: SentRequest[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit = {}) => {
      const headers = (init.headers ?? {}) as Record<string, string>;
      const request: SentRequest = {
        method: init.method ?? 'GET',
        path: url.replace(/^\/api/, ''),
        body: init.body ? JSON.parse(String(init.body)) : undefined,
        token: headers.authorization?.replace(/^Bearer /, ''),
      };
      requests.push(request);
      const { status, body } = handler(request) ?? {
        status: 404,
        body: { error: { code: 'NOT_FOUND', message: 'Not found' } },
      };
      return new Response(body === undefined ? null : JSON.stringify(body), {
        status,
        headers: { 'content-type': 'application/json' },
      });
    }),
  );
  return requests;
}

export function errorBody(code: string, message: string, details?: unknown) {
  return { error: { code, message, ...(details !== undefined && { details }) } };
}

// ── Fake WebSocket ───────────────────────────────────────────────────────────

/** Stands in for the browser's WebSocket. The test plays the server's part. */
export class FakeWebSocket extends EventTarget {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSED = 3;
  static instances: FakeWebSocket[] = [];

  readyState = FakeWebSocket.CONNECTING;
  /** Messages the app sent, parsed. */
  sent: ClientMessage[] = [];

  readonly url: string;

  constructor(url: string) {
    super();
    this.url = url;
    FakeWebSocket.instances.push(this);
  }

  send(data: string) {
    this.sent.push(JSON.parse(data) as ClientMessage);
  }

  /** The app closing it (e.g. leaving the page). */
  close() {
    if (this.readyState === FakeWebSocket.CLOSED) return;
    this.readyState = FakeWebSocket.CLOSED;
    this.dispatchEvent(new CloseEvent('close', { code: 1000 }));
  }

  // ── the server's side ──

  open() {
    this.readyState = FakeWebSocket.OPEN;
    this.dispatchEvent(new Event('open'));
  }

  receive(message: ServerMessage) {
    this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(message) }));
  }

  /** The server or the network closing it. */
  drop(code = 1006, reason = '') {
    this.readyState = FakeWebSocket.CLOSED;
    this.dispatchEvent(new CloseEvent('close', { code, reason }));
  }

  /** The types of the messages the app sent, e.g. ['auth', 'enter_game', 'move']. */
  sentTypes(): string[] {
    return this.sent.map((m) => m.type);
  }
}

export function useFakeWebSocket() {
  FakeWebSocket.instances = [];
  vi.stubGlobal('WebSocket', FakeWebSocket);
}

export function lastSocket(): FakeWebSocket {
  const socket = FakeWebSocket.instances.at(-1);
  if (!socket) throw new Error('No WebSocket was opened');
  return socket;
}

// ── Sample data ──────────────────────────────────────────────────────────────

export const ALICE = { playerId: 'p-alice', name: 'alice', kind: 'user' as const };
export const BOB = { playerId: 'p-bob', name: 'Guest-1234', kind: 'guest' as const };

export const ALICE_USER: User = {
  id: ALICE.playerId,
  username: 'alice',
  email: 'alice@example.com',
  createdAt: '2026-01-01T00:00:00.000Z',
};

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

/** An active game, alice (White) vs bob (Black), no moves yet; override any field. */
export function sampleGame(overrides: Partial<GameView> = {}): GameView {
  return {
    gameId: 'AbCd2345',
    status: 'active',
    white: ALICE,
    black: BOB,
    timeControl: { initialMs: 600_000, incrementMs: 0 },
    fen: START_FEN,
    turn: 'white',
    moves: [],
    clock: { whiteMs: 600_000, blackMs: 600_000, running: null },
    firstMoveMsLeft: 60_000,
    disconnectMsLeft: { white: null, black: null },
    drawOffer: null,
    result: null,
    rematch: { offeredBy: null, declinedBy: null, nextGameId: null, closed: false },
    rematchOf: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    startedAt: '2026-01-01T00:00:00.000Z',
    endedAt: null,
    ...overrides,
  };
}

// ── Rendering ────────────────────────────────────────────────────────────────

/** Log in as alice before rendering (a saved login token that GET /me accepts). */
export const ALICE_TOKEN = 'alice-login-token';
export function saveAliceLogin() {
  localStorage.setItem('quickchess.userToken', ALICE_TOKEN);
}

/**
 * The whole app (routes, session) at `path`, as main.tsx renders it (a data router, in memory).
 * `router` can go back (router.navigate(-1)) like the browser's Back button.
 */
export function renderApp(path: string, history: string[] = []) {
  const router = createMemoryRouter(
    [
      {
        path: '*',
        element: (
          <SessionProvider>
            <App />
          </SessionProvider>
        ),
      },
    ],
    { initialEntries: [...history, path] },
  );
  return { ...render(<RouterProvider router={router} />), router };
}
