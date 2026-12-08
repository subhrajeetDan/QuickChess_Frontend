/**
 * F1: log in, sign up, play as guest, staying logged in, and being sent to the login screen
 * (and back) when a page needs a player.
 */
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ALICE_TOKEN,
  ALICE_USER,
  errorBody,
  fakeBackend,
  renderApp,
  sampleGame,
  saveAliceLogin,
  useFakeWebSocket,
  type SentRequest,
} from '../test/helpers.tsx';

/** The usual answers: login works for alice / "correct horse", guests can be created. */
function backend(request: SentRequest) {
  const { method, path, body, token } = request;
  if (method === 'POST' && path === '/auth/login') {
    const { login, password } = body as { login: string; password: string };
    return login === 'alice' && password === 'correct horse'
      ? { status: 200, body: { user: ALICE_USER, token: ALICE_TOKEN } }
      : { status: 401, body: errorBody('INVALID_CREDENTIALS', 'Invalid login or password') };
  }
  if (method === 'POST' && path === '/guests') {
    return {
      status: 201,
      body: { guestId: 'g1', name: 'Guest-1234', createdAt: '', token: 'guest-token' },
    };
  }
  if (path === '/me' && token === ALICE_TOKEN)
    return { status: 200, body: { kind: 'user', user: ALICE_USER } };
  if (path === '/me') return { status: 401, body: errorBody('INVALID_TOKEN', 'Invalid') };
  if (path === '/me/games') return { status: 200, body: [] };
  return undefined;
}

beforeEach(() => {
  useFakeWebSocket(); // a game page must never reach a real server
});

describe('log in', () => {
  it('a correct login → the lobby, and the token is kept for next time', async () => {
    fakeBackend(backend);
    const user = userEvent.setup();
    renderApp('/');

    await user.type(await screen.findByLabelText('Username or email'), 'alice');
    await user.type(screen.getByLabelText('Password'), 'correct horse');
    await user.click(screen.getByRole('button', { name: 'Log in' }));

    expect(await screen.findByRole('heading', { name: 'Lobby' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Log out' })).toBeInTheDocument();
    expect(localStorage.getItem('quickchess.userToken')).toBe(ALICE_TOKEN);
  });

  it("a wrong password → the server's message, still on the login screen", async () => {
    fakeBackend(backend);
    const user = userEvent.setup();
    renderApp('/');

    await user.type(await screen.findByLabelText('Username or email'), 'alice');
    await user.type(screen.getByLabelText('Password'), 'wrong');
    await user.click(screen.getByRole('button', { name: 'Log in' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid login or password');
    expect(screen.getByRole('heading', { name: 'Log in' })).toBeInTheDocument();
  });

  it('server down → a clear message', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    const user = userEvent.setup();
    renderApp('/');

    await user.type(await screen.findByLabelText('Username or email'), 'alice');
    await user.type(screen.getByLabelText('Password'), 'x');
    await user.click(screen.getByRole('button', { name: 'Log in' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Cannot reach the server');
  });
});

describe('play as guest', () => {
  it('creates a guest for this tab → the lobby', async () => {
    fakeBackend(backend);
    const user = userEvent.setup();
    renderApp('/');

    await user.click(await screen.findByRole('button', { name: 'Play as guest' }));

    expect(await screen.findByRole('heading', { name: 'Lobby' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Leave' })).toBeInTheDocument();
    expect(sessionStorage.getItem('quickchess.guestToken')).toBe('guest-token');
  });
});

describe('a saved login', () => {
  it('still valid → straight to the lobby', async () => {
    fakeBackend(backend);
    saveAliceLogin();
    renderApp('/');

    expect(await screen.findByRole('heading', { name: 'Lobby' })).toBeInTheDocument();
  });

  it('rejected by the server (expired) → deleted, login screen', async () => {
    fakeBackend(backend);
    localStorage.setItem('quickchess.userToken', 'expired-token');
    renderApp('/lobby');

    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument();
    expect(localStorage.getItem('quickchess.userToken')).toBeNull();
  });

  it('server unreachable → kept for the next visit', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    saveAliceLogin();
    renderApp('/');

    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument();
    expect(localStorage.getItem('quickchess.userToken')).toBe(ALICE_TOKEN);
  });
});

describe('pages that need a player', () => {
  it('a game link while logged out → login, then back to that game', async () => {
    const requests = fakeBackend((request) => {
      if (request.path === '/games/AbCd2345/join') {
        return { status: 200, body: { ...sampleGame(), yourColor: 'white' } };
      }
      return backend(request);
    });
    const user = userEvent.setup();
    renderApp('/game/AbCd2345');

    await user.type(await screen.findByLabelText('Username or email'), 'alice');
    await user.type(screen.getByLabelText('Password'), 'correct horse');
    await user.click(screen.getByRole('button', { name: 'Log in' }));

    expect(await screen.findByRole('heading', { name: /Game AbCd2345/ })).toBeInTheDocument();
    expect(requests.some((r) => r.path === '/games/AbCd2345/join')).toBe(true);
  });

  it('a game link while logged out → the login screen says you were invited', async () => {
    fakeBackend(backend);
    renderApp('/game/AbCd2345');

    expect(await screen.findByText(/You've been invited to game/)).toHaveTextContent(
      "You've been invited to game AbCd2345. Log in, sign up, or play as a guest to join it.",
    );
  });

  it('no invite note on the plain login screen', async () => {
    fakeBackend(backend);
    renderApp('/');

    await screen.findByRole('heading', { name: 'Log in' });
    expect(screen.queryByText(/invited/)).not.toBeInTheDocument();
  });

  it('a game link → "Play as guest" → that game, as a guest', async () => {
    const requests = fakeBackend((request) =>
      request.path === '/games/AbCd2345/join'
        ? { status: 200, body: { ...sampleGame(), yourColor: 'black' } }
        : backend(request),
    );
    const user = userEvent.setup();
    renderApp('/game/AbCd2345');

    await user.click(await screen.findByRole('button', { name: 'Play as guest' }));

    expect(await screen.findByRole('heading', { name: /Game AbCd2345/ })).toBeInTheDocument();
    expect(requests.find((r) => r.path === '/games/AbCd2345/join')?.token).toBe('guest-token');
  });

  it('any other page while logged out (e.g. a replay) → login, then the lobby', async () => {
    fakeBackend(backend);
    const user = userEvent.setup();
    renderApp('/past-games/AbCd2345');

    await user.type(await screen.findByLabelText('Username or email'), 'alice');
    expect(screen.queryByText(/invited/)).not.toBeInTheDocument();
    await user.type(screen.getByLabelText('Password'), 'correct horse');
    await user.click(screen.getByRole('button', { name: 'Log in' }));

    expect(await screen.findByRole('heading', { name: 'Lobby' })).toBeInTheDocument();
  });

  it('logging out → the login screen; logging in again → the lobby, not the old page', async () => {
    fakeBackend(backend);
    saveAliceLogin();
    const user = userEvent.setup();
    renderApp('/lobby');

    await user.click(await screen.findByRole('button', { name: 'Log out' }));
    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument();
    expect(localStorage.getItem('quickchess.userToken')).toBeNull();

    await user.type(screen.getByLabelText('Username or email'), 'alice');
    await user.type(screen.getByLabelText('Password'), 'correct horse');
    await user.click(screen.getByRole('button', { name: 'Log in' }));
    expect(await screen.findByRole('heading', { name: 'Lobby' })).toBeInTheDocument();
  });
});

describe('sign up', () => {
  async function fillSignup(fields: { password?: string; confirm?: string } = {}) {
    const user = userEvent.setup();
    renderApp('/signup');
    await user.type(await screen.findByLabelText('Username'), 'alice');
    await user.type(screen.getByLabelText('Email'), 'alice@example.com');
    await user.type(screen.getByLabelText(/^Password/), fields.password ?? 'correct horse');
    await user.type(screen.getByLabelText('Repeat password'), fields.confirm ?? 'correct horse');
    await user.click(screen.getByRole('button', { name: 'Create account' }));
  }

  it('success → the lobby, logged in', async () => {
    const requests = fakeBackend((request) =>
      request.path === '/auth/signup'
        ? { status: 201, body: { user: ALICE_USER, token: ALICE_TOKEN } }
        : backend(request),
    );

    await fillSignup();

    expect(await screen.findByRole('heading', { name: 'Lobby' })).toBeInTheDocument();
    expect(requests.find((r) => r.path === '/auth/signup')?.body).toEqual({
      username: 'alice',
      email: 'alice@example.com',
      password: 'correct horse',
    });
  });

  it('no "Play as guest instead" without an invite', async () => {
    fakeBackend(backend);
    renderApp('/signup');

    await screen.findByRole('heading', { name: 'Sign up' });
    expect(screen.queryByRole('button', { name: 'Play as guest instead' })).not.toBeInTheDocument();
    expect(screen.queryByText(/invited/)).not.toBeInTheDocument();
  });

  it('passwords that differ → shown at once, nothing sent', async () => {
    const requests = fakeBackend(backend);

    await fillSignup({ confirm: 'something else' });

    expect(await screen.findByText('The passwords do not match')).toBeInTheDocument();
    expect(requests.some((r) => r.path === '/auth/signup')).toBe(false);
  });

  it("the server's problems are shown next to the fields", async () => {
    fakeBackend((request) =>
      request.path === '/auth/signup'
        ? {
            status: 400,
            body: errorBody('VALIDATION_ERROR', 'Invalid', [
              { path: 'password', message: 'Password must be at least 8 characters' },
            ]),
          }
        : backend(request),
    );

    await fillSignup({ password: 'short', confirm: 'short' });

    expect(await screen.findByText('Password must be at least 8 characters')).toBeInTheDocument();
    expect(screen.getByLabelText(/^Password/)).toHaveAttribute('aria-invalid', 'true');
  });

  describe('from a game link (a first-time visitor)', () => {
    /** Open the game link logged out, then follow "Sign up". */
    async function toSignupFromInvite(user: ReturnType<typeof userEvent.setup>) {
      renderApp('/game/AbCd2345');
      await user.click(await screen.findByRole('link', { name: 'Sign up' }));
      await screen.findByRole('heading', { name: 'Sign up' });
    }

    const joinAnswers = (request: SentRequest) => {
      if (request.path === '/auth/signup') {
        return { status: 201, body: { user: ALICE_USER, token: ALICE_TOKEN } };
      }
      if (request.path === '/games/AbCd2345/join') {
        return { status: 200, body: { ...sampleGame(), yourColor: 'black' } };
      }
      return backend(request);
    };

    it('the sign-up form keeps the invite; creating the account → that game', async () => {
      const requests = fakeBackend(joinAnswers);
      const user = userEvent.setup();
      await toSignupFromInvite(user);

      expect(screen.getByText(/You've been invited to game/)).toHaveTextContent(
        "You'll join it as soon as your account is created.",
      );
      await user.type(screen.getByLabelText('Username'), 'alice');
      await user.type(screen.getByLabelText('Email'), 'alice@example.com');
      await user.type(screen.getByLabelText(/^Password/), 'correct horse');
      await user.type(screen.getByLabelText('Repeat password'), 'correct horse');
      await user.click(screen.getByRole('button', { name: 'Create account' }));

      expect(await screen.findByRole('heading', { name: /Game AbCd2345/ })).toBeInTheDocument();
      expect(requests.find((r) => r.path === '/games/AbCd2345/join')?.token).toBe(ALICE_TOKEN);
    });

    it('"Play as guest instead" → that game, as a guest, no account made', async () => {
      const requests = fakeBackend(joinAnswers);
      const user = userEvent.setup();
      await toSignupFromInvite(user);

      await user.click(screen.getByRole('button', { name: 'Play as guest instead' }));

      expect(await screen.findByRole('heading', { name: /Game AbCd2345/ })).toBeInTheDocument();
      expect(requests.some((r) => r.path === '/auth/signup')).toBe(false);
      expect(requests.find((r) => r.path === '/games/AbCd2345/join')?.token).toBe('guest-token');
    });
  });

  it('a taken username → shown under the username', async () => {
    fakeBackend((request) =>
      request.path === '/auth/signup'
        ? { status: 409, body: errorBody('USERNAME_TAKEN', 'Username already taken') }
        : backend(request),
    );

    await fillSignup();

    await waitFor(() =>
      expect(screen.getByLabelText('Username')).toHaveAttribute('aria-invalid', 'true'),
    );
    expect(screen.getByText('Username already taken')).toBeInTheDocument();
  });
});
