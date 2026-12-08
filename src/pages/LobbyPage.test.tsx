/**
 * F2: the lobby — create a game, join one by ID or link, your recent games.
 */
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import type { GameSummary } from '../api/types.ts';
import {
  ALICE_TOKEN,
  ALICE_USER,
  BOB,
  errorBody,
  fakeBackend,
  renderApp,
  sampleGame,
  saveAliceLogin,
  useFakeWebSocket,
  type FakeResponse,
  type SentRequest,
} from '../test/helpers.tsx';

beforeEach(() => {
  useFakeWebSocket();
  saveAliceLogin();
});

/** alice is logged in; `extra` answers the requests a test is about. */
function backend(extra: (request: SentRequest) => FakeResponse | undefined = () => undefined) {
  return fakeBackend((request) => {
    const answer = extra(request);
    if (answer) return answer;
    if (request.path === '/me') return { status: 200, body: { kind: 'user', user: ALICE_USER } };
    if (request.path === '/me/games') return { status: 200, body: [] };
    if (request.path.endsWith('/join')) {
      return { status: 200, body: { ...sampleGame(), yourColor: 'white' } };
    }
    return undefined;
  });
}

describe('create a game', () => {
  it('with the chosen color → the new game page', async () => {
    const requests = backend((request) =>
      request.method === 'POST' && request.path === '/games'
        ? { status: 201, body: { ...sampleGame({ status: 'waiting' }), yourColor: 'black' } }
        : undefined,
    );
    const user = userEvent.setup();
    renderApp('/lobby');

    await user.click(await screen.findByRole('button', { name: /Black/ }));
    expect(screen.getByRole('button', { name: /Black/ })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: 'Create game' }));

    expect(await screen.findByRole('heading', { name: /Game AbCd2345/ })).toBeInTheDocument();
    expect(requests.find((r) => r.path === '/games')).toMatchObject({
      body: { color: 'black' },
      token: ALICE_TOKEN,
    });
  });

  it('the token was rejected → back to the login screen', async () => {
    backend((request) =>
      request.path === '/games'
        ? { status: 401, body: errorBody('INVALID_TOKEN', 'Unknown or expired token') }
        : undefined,
    );
    const user = userEvent.setup();
    renderApp('/lobby');

    await user.click(await screen.findByRole('button', { name: 'Create game' }));

    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument();
  });
});

describe('join a game', () => {
  it('a pasted link → that game', async () => {
    const requests = backend();
    const user = userEvent.setup();
    renderApp('/lobby');

    await user.type(
      await screen.findByLabelText('Game ID or link'),
      'http://localhost:5173/game/AbCd2345',
    );
    await user.click(screen.getByRole('button', { name: 'Join game' }));

    expect(await screen.findByRole('heading', { name: /Game AbCd2345/ })).toBeInTheDocument();
    expect(requests.some((r) => r.path === '/games/AbCd2345/join')).toBe(true);
  });

  it('not an ID → explained, nothing sent', async () => {
    const requests = backend();
    const user = userEvent.setup();
    renderApp('/lobby');

    await user.type(await screen.findByLabelText('Game ID or link'), 'hello');
    await user.click(screen.getByRole('button', { name: 'Join game' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Enter an 8-character game ID, or paste the game link.',
    );
    expect(requests.some((r) => r.path.endsWith('/join'))).toBe(false);
  });

  it.each([
    ['GAME_FULL', 409, 'This game already has two players.'],
    ['GAME_NOT_FOUND', 404, 'There is no live game with this ID.'],
  ])('%s → explained in the lobby', async (code, status, text) => {
    backend((request) =>
      request.path.endsWith('/join') ? { status, body: errorBody(code, 'x') } : undefined,
    );
    const user = userEvent.setup();
    renderApp('/lobby');

    await user.type(await screen.findByLabelText('Game ID or link'), 'AbCd2345');
    await user.click(screen.getByRole('button', { name: 'Join game' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(text);
    expect(screen.getByRole('heading', { name: 'Lobby' })).toBeInTheDocument();
  });
});

describe('your current games', () => {
  const summary = (overrides: Partial<GameSummary>): GameSummary => ({
    gameId: 'AbCd2345',
    status: 'active',
    yourColor: 'white',
    opponent: BOB,
    movesPlayed: 0,
    createdAt: '',
    ...overrides,
  });

  it('one row per game: opponent and state; each opens the game', async () => {
    backend((request) =>
      request.path === '/me/games'
        ? {
            status: 200,
            body: [
              summary({ gameId: 'Wait2345', status: 'waiting', opponent: null }),
              summary({ gameId: 'Play2345', movesPlayed: 12 }),
            ],
          }
        : undefined,
    );
    renderApp('/lobby');

    const rows = within(await screen.findByRole('list')).getAllByRole('link');
    expect(rows.map((row) => row.getAttribute('href'))).toEqual([
      '/game/Wait2345',
      '/game/Play2345',
    ]);
    expect(rows[0]).toHaveTextContent('nobody yet');
    expect(rows[0]).toHaveTextContent('Waiting for an opponent');
    expect(rows[1]).toHaveTextContent('Guest-1234 (guest)');
    expect(rows[1]).toHaveTextContent('In progress · 12 moves');
  });

  it('no Past games link or record in the lobby (both live on Past games, in the header)', async () => {
    const requests = backend();
    renderApp('/lobby');

    await screen.findByRole('heading', { name: 'Lobby' });
    const links = screen.getAllByRole('link', { name: /Past games/ });
    expect(links).toHaveLength(1);
    expect(links[0]?.closest('header')).not.toBeNull();
    expect(screen.queryByLabelText('Your record')).not.toBeInTheDocument();
    expect(requests.some((r) => r.path === '/me/stats')).toBe(false);
  });

  it('no games (or the list fails to load) → no list, the lobby still works', async () => {
    backend((request) =>
      request.path === '/me/games' ? { status: 500, body: errorBody('INTERNAL', 'x') } : undefined,
    );
    renderApp('/lobby');

    expect(await screen.findByRole('button', { name: 'Create game' })).toBeInTheDocument();
    expect(screen.queryByText('Your current games')).not.toBeInTheDocument();
  });
});
