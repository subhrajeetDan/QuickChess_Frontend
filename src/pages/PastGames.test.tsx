/**
 * F5: Past games (/past-games: filter, pages) and the replay of one game (/past-games/:id).
 */
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PastGame, PastGameSummary, PastGamesPage } from '../api/types.ts';
import {
  ALICE_TOKEN,
  ALICE_USER,
  errorBody,
  fakeBackend,
  renderApp,
  saveAliceLogin,
  useFakeWebSocket,
  type FakeResponse,
  type SentRequest,
} from '../test/helpers.tsx';

beforeEach(() => {
  useFakeWebSocket();
  saveAliceLogin();
  vi.stubGlobal('scrollTo', vi.fn()); // changing page scrolls to the top; jsdom can't scroll
});

/** alice logged in; `extra` answers the requests a test is about. */
function backend(extra: (request: SentRequest) => FakeResponse | undefined) {
  return fakeBackend((request) => {
    const answer = extra(request);
    if (answer) return answer;
    if (request.path === '/me') return { status: 200, body: { kind: 'user', user: ALICE_USER } };
    if (request.path === '/me/games') return { status: 200, body: [] };
    return undefined;
  });
}

const summary = (overrides: Partial<PastGameSummary> = {}): PastGameSummary => ({
  gameId: 'Past2345',
  yourColor: 'white',
  opponent: { name: 'bob', kind: 'user' },
  result: { winner: 'white', reason: 'checkmate' },
  outcome: 'win',
  movesPlayed: 23,
  hasMoves: true,
  endedAt: '2026-12-01T10:00:00.000Z',
  ...overrides,
});

const pageOf = (games: PastGameSummary[], overrides: Partial<PastGamesPage> = {}) => ({
  games,
  page: 1,
  pageSize: 20,
  total: games.length,
  totalPages: games.length > 0 ? 1 : 0,
  ...overrides,
});

/** The /me/past-games requests made, as "result:page" (e.g. "all:1"). */
const historyQueries = (requests: SentRequest[]) =>
  requests
    .filter((r) => r.path.startsWith('/me/past-games?'))
    .map((r) => {
      const params = new URLSearchParams(r.path.split('?')[1]);
      return `${params.get('result')}:${params.get('page')}`;
    });

describe('the list', () => {
  it('one row per game: outcome, opponent, result, moves; each opens the replay', async () => {
    const requests = backend((r) =>
      r.path.startsWith('/me/past-games?')
        ? {
            status: 200,
            body: pageOf([
              summary(),
              summary({
                gameId: 'Lost2345',
                yourColor: 'black',
                opponent: { name: 'Guest-1234', kind: 'guest' },
                result: { winner: 'white', reason: 'resignation' },
                outcome: 'loss',
                movesPlayed: 8,
                hasMoves: false,
              }),
            ]),
          }
        : undefined,
    );
    renderApp('/past-games');

    const rows = within(await screen.findByRole('list')).getAllByRole('link');
    expect(rows.map((row) => row.getAttribute('href'))).toEqual([
      '/past-games/Past2345',
      '/past-games/Lost2345',
    ]);
    expect(rows[0]).toHaveTextContent('Won');
    expect(rows[0]).toHaveTextContent('vs bob');
    expect(rows[0]).toHaveTextContent('Checkmate.');
    expect(rows[0]).toHaveTextContent('23 moves');
    expect(rows[1]).toHaveTextContent('Lost');
    expect(rows[1]).toHaveTextContent('vs Guest-1234 (guest)');
    expect(screen.getByText('Showing 1–2 of 2')).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Pages' })).not.toBeInTheDocument();
    expect(historyQueries(requests)).toEqual(['all:1']);
    expect(requests.at(-1)?.token).toBe(ALICE_TOKEN);
  });

  it('your record above the list: games, won, lost, drawn', async () => {
    backend((r) => {
      if (r.path === '/me/stats') {
        return { status: 200, body: { played: 7, wins: 4, losses: 2, draws: 1 } };
      }
      return r.path.startsWith('/me/past-games?')
        ? { status: 200, body: pageOf([summary()]) }
        : undefined;
    });
    renderApp('/past-games');

    const record = await screen.findByLabelText('Your record');
    expect(record).toHaveTextContent(/7\s*Games/);
    expect(record).toHaveTextContent(/4\s*Won/);
    expect(record).toHaveTextContent(/2\s*Lost/);
    expect(record).toHaveTextContent(/1\s*Drawn/);
  });

  it('no games yet → no record boxes, just "No finished games yet."', async () => {
    backend((r) => {
      if (r.path === '/me/stats') {
        return { status: 200, body: { played: 0, wins: 0, losses: 0, draws: 0 } };
      }
      return r.path.startsWith('/me/past-games?') ? { status: 200, body: pageOf([]) } : undefined;
    });
    renderApp('/past-games');

    expect(await screen.findByText('No finished games yet.')).toBeInTheDocument();
    expect(screen.queryByLabelText('Your record')).not.toBeInTheDocument();
  });

  it('a filter → asks for those games from page 1; the chosen filter is marked', async () => {
    const requests = backend((r) =>
      r.path.startsWith('/me/past-games?') ? { status: 200, body: pageOf([summary()]) } : undefined,
    );
    const user = userEvent.setup();
    renderApp('/past-games?page=2');
    await screen.findByText(/Showing/);

    const filters = screen.getByRole('group', { name: 'Filter by result' });
    await user.click(within(filters).getByRole('button', { name: 'Lost' }));

    await screen.findByText(/Showing/);
    expect(historyQueries(requests)).toEqual(['all:2', 'loss:1']);
    expect(within(filters).getByRole('button', { name: 'Lost' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(within(filters).getByRole('button', { name: 'All' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('pages at the end of the list: first, last, the ones around the current; Next/Previous', async () => {
    const requests = backend((r) => {
      if (!r.path.startsWith('/me/past-games?')) return undefined;
      const page = Number(new URLSearchParams(r.path.split('?')[1]).get('page'));
      const games = Array.from({ length: 20 }, (_, i) => summary({ gameId: `G${page}x${i}` }));
      return { status: 200, body: pageOf(games, { page, total: 200, totalPages: 10 }) };
    });
    const user = userEvent.setup();
    renderApp('/past-games?page=5');

    const pages = await screen.findByRole('navigation', { name: 'Pages' });
    const numbers = within(pages)
      .getAllByRole('button')
      .map((b) => b.textContent);
    expect(numbers).toEqual(['← Previous', '1', '4', '5', '6', '10', 'Next →']);
    expect(within(pages).getByRole('button', { name: '5' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByText('Showing 81–100 of 200')).toBeInTheDocument();

    await user.click(within(pages).getByRole('button', { name: 'Next →' }));
    await screen.findByText('Showing 101–120 of 200');
    await user.click(screen.getByRole('button', { name: '10' }));
    await screen.findByText('Showing 181–200 of 200');

    expect(screen.getByRole('button', { name: 'Next →' })).toBeDisabled();
    expect(historyQueries(requests)).toEqual(['all:5', 'all:6', 'all:10']);
  });

  it.each([
    ['/past-games', 'No finished games yet.'],
    ['/past-games?result=draw', 'No games with this result yet.'],
  ])('%s with no games → %j', async (path, text) => {
    backend((r) =>
      r.path.startsWith('/me/past-games?') ? { status: 200, body: pageOf([]) } : undefined,
    );
    renderApp(path);

    expect(await screen.findByText(text)).toBeInTheDocument();
  });

  it('a page past the end → says so, with a way to page 1', async () => {
    backend((r) =>
      r.path.startsWith('/me/past-games?')
        ? { status: 200, body: pageOf([], { page: 9, total: 3, totalPages: 1 }) }
        : undefined,
    );
    renderApp('/past-games?page=9');

    expect(await screen.findByText(/There is no page 9\./)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Go to page 1' })).toBeInTheDocument();
  });

  it('the server fails → an error message', async () => {
    backend((r) =>
      r.path.startsWith('/me/past-games?')
        ? { status: 500, body: errorBody('INTERNAL_ERROR', 'x') }
        : undefined,
    );
    renderApp('/past-games');

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load your past games.');
  });

  it('a guest → told past games are for accounts; nothing is asked', async () => {
    localStorage.clear();
    sessionStorage.setItem('quickchess.guestToken', 'guest-token');
    const requests = fakeBackend((r) =>
      r.path === '/me'
        ? {
            status: 200,
            body: { kind: 'guest', guest: { guestId: 'g1', name: 'Guest-1234', createdAt: '' } },
          }
        : undefined,
    );
    renderApp('/past-games');

    expect(await screen.findByText(/Past games are kept for accounts only/)).toBeInTheDocument();
    expect(requests.some((r) => r.path.startsWith('/me/past-games'))).toBe(false);
  });
});

// ── The replay ───────────────────────────────────────────────────────────────

const pastGame = (overrides: Partial<PastGame> = {}): PastGame => ({
  gameId: 'Past2345',
  white: { name: 'alice', kind: 'user' },
  black: { name: 'bob', kind: 'user' },
  yourColor: 'white',
  result: { winner: 'black', reason: 'resignation' },
  outcome: 'loss',
  timeControl: { initialMs: 600_000, incrementMs: 0 },
  finalClock: { whiteMs: 500_000, blackMs: 540_000 },
  finalFen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2',
  movesPlayed: 3,
  moves: [
    { color: 'white', from: 'e2', to: 'e4', san: 'e4', clockMsLeft: 590_000 },
    { color: 'black', from: 'e7', to: 'e5', san: 'e5', clockMsLeft: 580_000 },
    { color: 'white', from: 'g1', to: 'f3', san: 'Nf3', clockMsLeft: 570_000 },
  ],
  rematchOf: null,
  createdAt: '2026-12-01T09:50:00.000Z',
  startedAt: '2026-12-01T09:51:00.000Z',
  endedAt: '2026-12-01T10:00:00.000Z',
  ...overrides,
});

function openReplay(game: PastGame | FakeResponse) {
  const response = 'status' in game ? game : { status: 200, body: game };
  const requests = backend((r) => (r.path.startsWith('/me/past-games/') ? response : undefined));
  renderApp('/past-games/Past2345');
  return requests;
}

/** The highlighted move in the move strip (its SAN), or undefined at the start. */
function currentMove(): string | null | undefined {
  return document.querySelector('[aria-current="step"]')?.textContent;
}

describe('the replay', () => {
  it('opens on the final position: result, players, final clocks, all moves', async () => {
    const requests = openReplay(pastGame());

    expect(await screen.findByText('Move 3 of 3')).toBeInTheDocument();
    expect(requests.some((r) => r.path === '/me/past-games/Past2345')).toBe(true);
    expect(screen.getByRole('heading', { name: 'Game Past2345' })).toBeInTheDocument();
    expect(screen.getByText('You lost')).toBeInTheDocument();
    expect(screen.getByText('You resigned.')).toBeInTheDocument();
    expect(screen.getByText(/— you/).parentElement).toHaveTextContent('alice — you');
    expect(screen.getByText('8:20')).toBeInTheDocument(); // white's final clock
    expect(screen.getByText('9:00')).toBeInTheDocument(); // black's
    expect(currentMove()).toBe('Nf3');
    expect(screen.getByRole('button', { name: 'Next move' })).toBeDisabled();
  });

  it('step buttons go back and forth; the clocks follow the moves', async () => {
    openReplay(pastGame());
    const user = userEvent.setup();
    await screen.findByText('Move 3 of 3');

    await user.click(screen.getByRole('button', { name: 'Previous move' }));
    expect(screen.getByText('Move 2 of 3')).toBeInTheDocument();
    expect(currentMove()).toBe('e5');
    expect(screen.getByText('9:50')).toBeInTheDocument(); // white after e4
    expect(screen.getByText('9:40')).toBeInTheDocument(); // black after e5

    await user.click(screen.getByRole('button', { name: 'First position' }));
    expect(screen.getByText('Start')).toBeInTheDocument();
    expect(currentMove()).toBeUndefined();
    expect(screen.getAllByText('10:00')).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Previous move' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Next move' }));
    expect(screen.getByText('Move 1 of 3')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Last position' }));
    expect(screen.getByText('Move 3 of 3')).toBeInTheDocument();
  });

  it('the arrow keys, Home and End step too; clicking a move jumps to it', async () => {
    openReplay(pastGame());
    const user = userEvent.setup();
    await screen.findByText('Move 3 of 3');

    // The key listener is attached by an effect, which React may run a moment after showing the
    // page: press Home until it takes effect (pressing it again changes nothing).
    await waitFor(() => {
      fireEvent.keyDown(window, { key: 'Home' });
      expect(screen.getByText('Start')).toBeInTheDocument();
    });
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(screen.getByText('Move 2 of 3')).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    expect(screen.getByText('Move 1 of 3')).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'End' });
    expect(screen.getByText('Move 3 of 3')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Move 2: Black e5' }));
    expect(screen.getByText('Move 2 of 3')).toBeInTheDocument();
  });

  it('the move strip: one line in notation with move numbers; the current move in plain English', async () => {
    openReplay(pastGame());
    const user = userEvent.setup();
    await screen.findByText('Move 3 of 3');

    expect(screen.getByRole('list', { name: 'Moves' })).toHaveTextContent('1.e4e52.Nf3');
    expect(screen.getByText('White: Knight g1 to f3')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Move 1: White e4' }));
    expect(currentMove()).toBe('e4');
    expect(screen.getByText('White: Pawn e2 to e4')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'First position' }));
    expect(screen.queryByText(/^White: |^Black: /)).not.toBeInTheDocument();
  });

  it('a game against a guest (moves not saved) → final position, no steps, a note', async () => {
    openReplay(
      pastGame({
        black: { name: 'Guest-1234', kind: 'guest' },
        moves: [],
        movesPlayed: 40,
      }),
    );

    expect(
      await screen.findByText(/Moves are saved only for games between two accounts/),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Next move' })).not.toBeInTheDocument();
  });

  it('a game with no moves at all (draw before move 1) → "No moves were played"', async () => {
    openReplay(
      pastGame({
        moves: [],
        movesPlayed: 0,
        result: { winner: null, reason: 'draw_agreed' },
        outcome: 'draw',
      }),
    );

    expect(await screen.findByText('No moves were played in this game.')).toBeInTheDocument();
    expect(screen.queryByText(/two accounts/)).not.toBeInTheDocument();
  });

  it('not one of your games → "not in your past games" (the header has the way back)', async () => {
    openReplay({ status: 404, body: errorBody('GAME_NOT_FOUND', 'Game not found') });

    expect(await screen.findByText('This game is not in your past games.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Back to/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Back' })).toBeInTheDocument();
  });
});
