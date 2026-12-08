/**
 * F3 and later: the live game page. The test plays the server's part through a fake WebSocket:
 * it sends `game_state` messages and checks what the page shows and what it sends back.
 */
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameView, PlayedMove, ServerMessage } from '../api/types.ts';
import {
  ALICE,
  ALICE_TOKEN,
  ALICE_USER,
  errorBody,
  fakeBackend,
  FakeWebSocket,
  lastSocket,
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

/** alice logged in; joining any game returns `game` with alice as `yourColor`. */
function backend(
  game: GameView,
  yourColor: 'white' | 'black' = 'white',
  extra: (request: SentRequest) => FakeResponse | undefined = () => undefined,
) {
  return fakeBackend((request) => {
    const answer = extra(request);
    if (answer) return answer;
    if (request.path === '/me') return { status: 200, body: { kind: 'user', user: ALICE_USER } };
    if (request.path === '/me/games') return { status: 200, body: [] };
    if (request.path.endsWith('/join')) {
      const gameId = request.path.split('/')[2];
      return { status: 200, body: { ...game, gameId, yourColor } };
    }
    return undefined;
  });
}

/** Open the game page and let the fake server accept the connection. */
async function openGame(game: GameView = sampleGame(), yourColor: 'white' | 'black' = 'white') {
  backend(game, yourColor);
  renderApp(`/game/${game.gameId}`);
  await screen.findByRole('heading', { name: /Game/ });
  // The socket is opened by an effect, which React may run a moment after showing the page.
  await waitFor(() => expect(FakeWebSocket.instances).not.toHaveLength(0));
  const socket = lastSocket();
  act(() => socket.open());
  act(() => socket.receive({ type: 'authenticated', player: ALICE }));
  return socket;
}

function serverSends(message: ServerMessage) {
  act(() => lastSocket().receive(message));
}

/** The server's new state for the game, as alice (white unless said otherwise). */
function stateIs(game: GameView, yourColor: 'white' | 'black' = 'white') {
  serverSends({ type: 'game_state', game, yourColor });
}

const E4: PlayedMove = { color: 'white', from: 'e2', to: 'e4', san: 'e4', clockMsLeft: 600_000 };
const E5: PlayedMove = { color: 'black', from: 'e7', to: 'e5', san: 'e5', clockMsLeft: 600_000 };

function square(name: string): HTMLElement {
  const element = document.querySelector<HTMLElement>(`[data-square="${name}"]`);
  if (!element) throw new Error(`No square ${name}`);
  return element;
}

describe('opening the page', () => {
  it('joins over HTTP, then connects: auth with the token, then enter_game', async () => {
    const socket = await openGame();

    expect(socket.sent).toEqual([
      { type: 'auth', token: ALICE_TOKEN },
      { type: 'enter_game', gameId: 'AbCd2345' },
    ]);
  });

  it('a game that does not exist → explained (the header has the way back)', async () => {
    backend(sampleGame(), 'white', (request) =>
      request.path.endsWith('/join')
        ? { status: 404, body: errorBody('GAME_NOT_FOUND', 'Game not found') }
        : undefined,
    );
    renderApp('/game/AbCd2345');

    expect(await screen.findByText(/There is no live game with this ID/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Back to/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Back' })).toBeInTheDocument();
  });

  it('no longer live but one of your saved games → the replay opens instead', async () => {
    backend(sampleGame(), 'white', (request) => {
      if (request.path.endsWith('/join')) {
        return { status: 404, body: errorBody('GAME_NOT_FOUND', 'Game not found') };
      }
      if (request.path === '/me/past-games/AbCd2345') {
        return {
          status: 200,
          body: {
            gameId: 'AbCd2345',
            white: { name: 'alice', kind: 'user' },
            black: { name: 'bob', kind: 'user' },
            yourColor: 'white',
            result: { winner: 'white', reason: 'resignation' },
            outcome: 'win',
            timeControl: { initialMs: 600_000, incrementMs: 0 },
            finalClock: { whiteMs: 600_000, blackMs: 600_000 },
            finalFen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
            movesPlayed: 1,
            moves: [E4],
            rematchOf: null,
            createdAt: '',
            startedAt: '',
            endedAt: '2026-12-01T10:00:00.000Z',
          },
        };
      }
      return undefined;
    });
    renderApp('/game/AbCd2345');

    expect(await screen.findByText('Move 1 of 1')).toBeInTheDocument();
    expect(FakeWebSocket.instances).toHaveLength(0); // no live connection for a finished game
  });

  it('shows both players, the clocks, whose move it is, and the opening-move rule', async () => {
    await openGame();

    expect(screen.getByText('Guest-1234')).toBeInTheDocument();
    expect(screen.getByText(/— you/)).toBeInTheDocument();
    expect(screen.getAllByText('10:00')).toHaveLength(2);
    expect(screen.getByText('Your move.')).toBeInTheDocument();
    expect(screen.getByText(/Make your first move within 60 s, or you lose\./)).toBeInTheDocument();
  });

  it('waiting for an opponent', async () => {
    await openGame(sampleGame({ status: 'waiting', black: null, firstMoveMsLeft: null }));

    expect(screen.getByText('Waiting for an opponent. Send them the link.')).toBeInTheDocument();
    expect(screen.getByText('waiting for opponent…')).toBeInTheDocument();
  });
});

describe('leaving a game nobody has joined', () => {
  const waiting = () => sampleGame({ status: 'waiting', black: null, firstMoveMsLeft: null });

  /** You (White) created a game from the lobby and wait on its page. `cancel` answers DELETE. */
  async function waitingGame(cancel: FakeResponse = { status: 204 }) {
    const requests = backend(waiting(), 'white', (request) =>
      request.method === 'DELETE' ? cancel : undefined,
    );
    const { router } = renderApp('/game/AbCd2345', ['/lobby']);
    await screen.findByRole('heading', { name: /Game AbCd2345/ });
    await waitFor(() => expect(FakeWebSocket.instances).not.toHaveLength(0));
    act(() => lastSocket().open());
    act(() => lastSocket().receive({ type: 'authenticated', player: ALICE }));
    return { requests, router };
  }

  const goBack = (router: { navigate(to: number): Promise<void> }) =>
    act(() => router.navigate(-1));
  const deletes = (requests: SentRequest[]) => requests.filter((r) => r.method === 'DELETE');

  it('Back → asks first; "Stay and wait" stays on the game, nothing cancelled', async () => {
    const { requests, router } = await waitingGame();
    const user = userEvent.setup();

    await goBack(router);

    const dialog = screen.getByRole('alertdialog', { name: 'Leave and cancel this game?' });
    expect(dialog).toHaveTextContent(
      'Nobody has joined yet. If you leave now, the game is cancelled and the link you shared will stop working.',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Stay and wait' }));

    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Game AbCd2345/ })).toBeInTheDocument();
    expect(deletes(requests)).toEqual([]);
  });

  it('"Cancel game and leave" → the game is cancelled on the server, then back', async () => {
    const { requests, router } = await waitingGame();
    const user = userEvent.setup();

    await goBack(router);
    await user.click(screen.getByRole('button', { name: 'Cancel game and leave' }));

    expect(await screen.findByRole('heading', { name: 'Lobby' })).toBeInTheDocument();
    expect(deletes(requests)).toEqual([
      expect.objectContaining({ path: '/games/AbCd2345', token: ALICE_TOKEN }),
    ]);
  });

  it('any link out of the page (e.g. the logo) asks too', async () => {
    await waitingGame();
    const user = userEvent.setup();

    await user.click(screen.getByRole('link', { name: 'QuickChess' }));

    expect(screen.getByRole('alertdialog', { name: 'Leave and cancel this game?' })).toBeVisible();
  });

  it('the opponent joined just before the cancel arrived → stays, game on', async () => {
    const { router } = await waitingGame({
      status: 409,
      body: errorBody('GAME_NOT_WAITING', 'Your opponent has already joined this game'),
    });
    const user = userEvent.setup();

    await goBack(router);
    await user.click(screen.getByRole('button', { name: 'Cancel game and leave' }));

    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(screen.getByRole('heading', { name: /Game AbCd2345/ })).toBeInTheDocument();
  });

  it('the server cannot be reached → said in the dialog, still on the game', async () => {
    const { router } = await waitingGame({ status: 502 });
    const user = userEvent.setup();

    await goBack(router);
    await user.click(screen.getByRole('button', { name: 'Cancel game and leave' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not cancel the game.');
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
  });

  it('"Log out" is not held up by the question: straight to the login screen', async () => {
    await waitingGame();
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: 'Log out' }));

    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('once the opponent has joined, Back just goes back (no question)', async () => {
    const { requests, router } = await waitingGame();
    stateIs(sampleGame());

    await goBack(router);

    expect(await screen.findByRole('heading', { name: 'Lobby' })).toBeInTheDocument();
    expect(deletes(requests)).toEqual([]);
  });
});

describe('moves', () => {
  it('click a piece, then a square → the move is sent', async () => {
    const socket = await openGame();
    const user = userEvent.setup();

    await user.click(square('e2'));
    await user.click(square('e4'));

    expect(socket.sent.at(-1)).toEqual({ type: 'move', gameId: 'AbCd2345', from: 'e2', to: 'e4' });
  });

  it("can't move on the opponent's turn", async () => {
    const socket = await openGame(sampleGame(), 'black');
    const user = userEvent.setup();

    await user.click(square('e7'));
    await user.click(square('e5'));

    expect(socket.sentTypes()).not.toContain('move');
  });

  it('during the game there is no move list (only the board)', async () => {
    await openGame();

    stateIs(sampleGame({ moves: [E4, E5], turn: 'white', firstMoveMsLeft: null }));

    expect(screen.queryByRole('list', { name: 'Moves' })).not.toBeInTheDocument();
    expect(screen.queryByText(/Pawn e2 to e4/)).not.toBeInTheDocument();
  });

  it('a refused move → the reason, in plain words', async () => {
    await openGame();

    serverSends({ type: 'error', code: 'NOT_YOUR_TURN', message: 'x' });

    expect(screen.getByRole('alert')).toHaveTextContent("It's your opponent's turn.");
  });

  it('check is announced', async () => {
    await openGame();

    stateIs(
      sampleGame({
        turn: 'white',
        moves: [E4, { color: 'black', from: 'd8', to: 'h4', san: 'Qxf2+', clockMsLeft: 600_000 }],
        firstMoveMsLeft: null,
      }),
    );

    expect(screen.getByText('Check! Your king is attacked. Your move.')).toBeInTheDocument();
  });

  it('giving check → no warning for you, just whose move it is', async () => {
    await openGame(sampleGame(), 'black');

    stateIs(
      sampleGame({
        turn: 'white',
        moves: [E4, { color: 'black', from: 'd8', to: 'h4', san: 'Qxf2+', clockMsLeft: 600_000 }],
        firstMoveMsLeft: null,
      }),
      'black',
    );

    expect(screen.getByText('White to move.')).not.toHaveClass('bg-red-900/60');
    expect(screen.queryByText(/Check!/)).not.toBeInTheDocument();
  });
});

describe('resign and draw', () => {
  it('resign asks first, then sends', async () => {
    const socket = await openGame();
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: 'Resign' }));
    expect(socket.sentTypes()).not.toContain('resign');
    await user.click(screen.getByRole('button', { name: 'Yes, resign' }));

    expect(socket.sent.at(-1)).toEqual({ type: 'resign', gameId: 'AbCd2345' });
  });

  it('"Offer draw" is disabled until the first move, then sends the offer', async () => {
    const socket = await openGame();
    const user = userEvent.setup();

    expect(screen.getByRole('button', { name: 'Offer draw' })).toBeDisabled();

    stateIs(sampleGame({ moves: [E4], turn: 'black', firstMoveMsLeft: null }));
    await user.click(screen.getByRole('button', { name: 'Offer draw' }));

    expect(socket.sent.at(-1)).toEqual({ type: 'offer_draw', gameId: 'AbCd2345' });
  });

  it("while answering the opponent's offer there is no Resign; after declining it's back", async () => {
    const socket = await openGame();
    const user = userEvent.setup();
    const opened = { moves: [E4, E5], firstMoveMsLeft: null };

    stateIs(sampleGame({ ...opened, drawOffer: 'black' }));
    expect(screen.queryByRole('button', { name: 'Resign' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Offer draw' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Decline' }));
    expect(socket.sent.at(-1)).toEqual({ type: 'decline_draw', gameId: 'AbCd2345' });
    stateIs(sampleGame({ ...opened, drawOffer: null }));

    expect(screen.getByRole('button', { name: 'Resign' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Offer draw' })).toBeEnabled();
  });

  it('your own offer waiting for an answer → Resign stays', async () => {
    await openGame();

    stateIs(sampleGame({ moves: [E4], turn: 'black', firstMoveMsLeft: null, drawOffer: 'white' }));

    expect(screen.getByText('You offered a draw. Waiting for an answer…')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Resign' })).toBeInTheDocument();
  });

  it("the opponent's draw offer can be accepted", async () => {
    const socket = await openGame();
    const user = userEvent.setup();

    stateIs(sampleGame({ drawOffer: 'black' }));
    expect(screen.getByText('Your opponent offers a draw.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Accept' }));

    expect(socket.sent.at(-1)).toEqual({ type: 'accept_draw', gameId: 'AbCd2345' });
  });
});

describe('game over', () => {
  const won = (overrides: Partial<GameView> = {}) =>
    sampleGame({
      status: 'finished',
      result: { winner: 'white', reason: 'checkmate' },
      firstMoveMsLeft: null,
      ...overrides,
    });

  it('a panel over the board: the headline, then one short reason (nothing said twice)', async () => {
    await openGame();

    stateIs(won());

    const panel = screen.getByRole('alertdialog', { name: 'Game over' });
    expect(panel).toHaveTextContent(/^You wonCheckmate\./);
    // The status line beside the board says both in one sentence.
    expect(screen.getByText('You won. Checkmate.')).toBeInTheDocument();
  });

  it("White didn't play the opening move → plain words, not the rule", async () => {
    await openGame(sampleGame(), 'black');

    stateIs(won({ result: { winner: 'black', reason: 'no_first_move' } }), 'black');

    const panel = screen.getByRole('alertdialog', { name: 'Game over' });
    expect(panel).toHaveTextContent("You wonWhite didn't make a move.");
    expect(panel).not.toHaveTextContent(/60 seconds|opening move/);
  });

  it('"View board" closes it; the buttons move to the side; no "Show result"', async () => {
    await openGame();
    const user = userEvent.setup();
    stateIs(won());

    await user.click(screen.getByRole('button', { name: 'View board' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'New game' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Create game' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Show result' })).not.toBeInTheDocument();
  });

  it('after "View board": the New game form creates the next game here, with the chosen color', async () => {
    const game = won();
    const requests = backend(game, 'white', (request) =>
      request.method === 'POST' && request.path === '/games'
        ? { status: 201, body: { ...sampleGame({ gameId: 'Next2345' }), yourColor: 'black' } }
        : undefined,
    );
    renderApp(`/game/${game.gameId}`);
    await screen.findByRole('heading', { name: /Game/ });
    await waitFor(() => expect(FakeWebSocket.instances).not.toHaveLength(0));
    act(() => lastSocket().open());
    act(() => lastSocket().receive({ type: 'authenticated', player: ALICE }));
    stateIs(game);
    const user = userEvent.setup();

    // Not shown while the result panel is open.
    expect(screen.queryByRole('button', { name: 'Create game' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'View board' }));
    await user.click(screen.getByRole('button', { name: /Black/ }));
    await user.click(screen.getByRole('button', { name: 'Create game' }));

    expect(await screen.findByRole('heading', { name: /Game Next2345/ })).toBeInTheDocument();
    const created = requests.find((r) => r.method === 'POST' && r.path === '/games');
    expect(created?.body).toEqual({ color: 'black' });
  });

  it('after "View board": the move strip and steps under the board, as in a past game', async () => {
    await openGame();
    const user = userEvent.setup();
    stateIs(won({ moves: [E4, E5] }));
    expect(screen.queryByRole('list', { name: 'Moves' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'View board' }));

    expect(screen.getByRole('list', { name: 'Moves' })).toHaveTextContent('1.e4e5');
    expect(screen.getByText('Move 2 of 2')).toBeInTheDocument();
    expect(screen.getByText('Black: Pawn e7 to e5')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Previous move' }));
    expect(screen.getByText('Move 1 of 2')).toBeInTheDocument();
    expect(screen.getByText('White: Pawn e2 to e4')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'First position' }));
    expect(screen.getByText('Start')).toBeInTheDocument();
  });

  it('absent player endings say who was absent', async () => {
    await openGame();

    stateIs(won({ result: { winner: 'white', reason: 'disconnected' } }));

    expect(screen.getByRole('alertdialog')).toHaveTextContent('Black left the game.');
  });
});

describe('rematch', () => {
  const finished = (rematch: Partial<GameView['rematch']> = {}) =>
    sampleGame({
      status: 'finished',
      result: { winner: 'black', reason: 'resignation' },
      firstMoveMsLeft: null,
      rematch: { offeredBy: null, declinedBy: null, nextGameId: null, closed: false, ...rematch },
    });

  it('offer → sent; then "waiting for your opponent"', async () => {
    const socket = await openGame();
    const user = userEvent.setup();
    stateIs(finished());

    await user.click(screen.getByRole('button', { name: /Rematch/ }));
    expect(socket.sent.at(-1)).toEqual({ type: 'offer_rematch', gameId: 'AbCd2345' });

    stateIs(finished({ offeredBy: 'white' }));
    expect(screen.getByText('Rematch offered. Waiting for your opponent…')).toBeInTheDocument();
  });

  it("the opponent's offer → Accept / Decline; a decline is shown to the offerer", async () => {
    const socket = await openGame();
    const user = userEvent.setup();

    stateIs(finished({ offeredBy: 'black' }));
    await user.click(screen.getByRole('button', { name: 'Decline' }));
    expect(socket.sent.at(-1)).toEqual({ type: 'decline_rematch', gameId: 'AbCd2345' });

    stateIs(finished({ declinedBy: 'black' }));
    expect(screen.getByText('Your opponent declined the rematch.')).toBeInTheDocument();
  });

  it('the window closed (1 minute, or a player left) → no Rematch button, and no message', async () => {
    await openGame();
    stateIs(finished({ offeredBy: 'white' }));

    stateIs(finished({ closed: true }));

    expect(screen.queryByText(/no longer available/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Rematch/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/Waiting for your opponent/)).not.toBeInTheDocument();
  });

  it('once the new game exists, the page goes there', async () => {
    await openGame();
    stateIs(finished({ offeredBy: 'black' }));

    stateIs(finished({ nextGameId: 'Next2345' }));

    expect(await screen.findByRole('heading', { name: /Game Next2345/ })).toBeInTheDocument();
  });
});

describe('Offer draw and Rematch: one request per click', () => {
  const count = (socket: FakeWebSocket, type: string) =>
    socket.sentTypes().filter((sent) => sent === type).length;
  const opened = { moves: [E4], turn: 'black' as const, firstMoveMsLeft: null };

  it('a double click on "Offer draw" sends one offer; the button waits for the reply', async () => {
    const socket = await openGame();
    const user = userEvent.setup();
    stateIs(sampleGame(opened));

    await user.dblClick(screen.getByRole('button', { name: 'Offer draw' }));

    expect(count(socket, 'offer_draw')).toBe(1);
    expect(screen.getByRole('button', { name: 'Offer draw' })).toBeDisabled();
  });

  it('a double click on "Rematch" sends one offer', async () => {
    const socket = await openGame();
    const user = userEvent.setup();
    stateIs(
      sampleGame({
        status: 'finished',
        result: { winner: 'black', reason: 'resignation' },
        firstMoveMsLeft: null,
      }),
    );

    await user.dblClick(screen.getByRole('button', { name: /Rematch/ }));

    expect(count(socket, 'offer_rematch')).toBe(1);
    expect(screen.getByRole('button', { name: /Rematch/ })).toBeDisabled();
  });

  it('an error reply (e.g. the server refused) makes the button usable again', async () => {
    const socket = await openGame();
    const user = userEvent.setup();
    stateIs(sampleGame(opened));
    await user.click(screen.getByRole('button', { name: 'Offer draw' }));

    serverSends({ type: 'error', code: 'DRAW_ALREADY_OFFERED', message: 'x' });
    expect(screen.getByRole('button', { name: 'Offer draw' })).toBeEnabled();

    await user.click(screen.getByRole('button', { name: 'Offer draw' }));
    expect(count(socket, 'offer_draw')).toBe(2);
  });

  it('a new game state from the server makes the button usable again', async () => {
    await openGame();
    const user = userEvent.setup();
    stateIs(sampleGame(opened));
    await user.click(screen.getByRole('button', { name: 'Offer draw' }));

    // e.g. the opponent declined straight away: the offer is gone, Offer draw is back.
    stateIs(sampleGame({ ...opened, moves: [E4, E5], turn: 'white' }));

    expect(screen.getByRole('button', { name: 'Offer draw' })).toBeEnabled();
  });
});

describe('switching to another tab or app during the game', () => {
  /** The browser hides or shows the page (tab switch, app minimised, coming back). */
  function pageIs(state: 'hidden' | 'visible') {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
  }
  afterEach(() => {
    pageIs('visible');
  });

  const playing = () => sampleGame({ moves: [E4, E5], firstMoveMsLeft: null });

  it('hidden → the connection is closed (the server starts the 1-minute countdown), no retries', async () => {
    const socket = await openGame(playing());
    vi.useFakeTimers();

    pageIs('hidden');
    vi.advanceTimersByTime(30_000);

    expect(socket.readyState).toBe(FakeWebSocket.CLOSED);
    expect(FakeWebSocket.instances).toHaveLength(1); // not reconnecting while away
  });

  it('visible again → reconnects at once: auth, then enter_game', async () => {
    await openGame(playing());
    pageIs('hidden');

    pageIs('visible');

    expect(FakeWebSocket.instances).toHaveLength(2);
    const back = lastSocket();
    act(() => back.open());
    act(() => back.receive({ type: 'authenticated', player: ALICE }));
    expect(back.sent).toEqual([
      { type: 'auth', token: ALICE_TOKEN },
      { type: 'enter_game', gameId: 'AbCd2345' },
    ]);
  });

  it.each([
    ['waiting for an opponent (sharing the link)', { status: 'waiting', black: null }],
    [
      'after the game (the rematch offer stays open)',
      { status: 'finished', result: { winner: 'white', reason: 'resignation' } },
    ],
  ] as const)('not while %s: the connection stays open', async (_, overrides) => {
    const socket = await openGame(sampleGame({ ...overrides, firstMoveMsLeft: null }));

    pageIs('hidden');

    expect(socket.readyState).toBe(FakeWebSocket.OPEN);
    expect(FakeWebSocket.instances).toHaveLength(1);
  });
});

describe('connection', () => {
  it("the opponent's reconnect countdown", async () => {
    await openGame();

    stateIs(sampleGame({ disconnectMsLeft: { white: null, black: 45_000 } }));

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Black disconnected. Waiting for them to reconnect… (45 s)',
    );
  });

  it('your own connection drops → warned that you lose if not back within 1 minute', async () => {
    const socket = await openGame();

    act(() => socket.drop());

    expect(screen.getByRole('alert')).toHaveTextContent(
      "Connection lost. Reconnecting… If you're not back within 1 minute, you lose.",
    );
  });

  it('the server rejects the token (4401) → back to the login screen', async () => {
    const socket = await openGame();

    act(() => socket.drop(4401, 'Unknown or expired token'));

    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument();
    expect(localStorage.getItem('quickchess.userToken')).toBeNull();
  });
});
