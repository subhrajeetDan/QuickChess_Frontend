/**
 * Keeps track of who is using the app and remembers it between visits.
 *
 * Where tokens are kept:
 *   user login token → localStorage   (stays logged in after closing the browser; shared by
 *                                       all tabs; valid 7 days)
 *   guest token      → sessionStorage (one guest per tab, so two tabs can play each other;
 *                                       gone when the tab closes; the server forgets guests
 *                                       when it restarts anyway)
 *
 * When the page opens, a saved token is checked with the server (GET /me, which answers for
 * both kinds of token). A token the server rejects (401) is deleted; if the server can't be
 * reached, the token is kept for the next visit.
 */
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, ApiError } from '../api/http.ts';
import type { AuthResult, GuestWithToken, Me } from '../api/types.ts';
import { SessionContext, type Session, type SessionActions } from './session.ts';

const USER_TOKEN_KEY = 'quickchess.userToken';
const GUEST_TOKEN_KEY = 'quickchess.guestToken';

/**
 * Who the token in `storage` under `key` belongs to, or undefined if there is none or the
 * server can't confirm it. A rejected token (401) is deleted.
 */
async function check(storage: Storage, key: string): Promise<Session | undefined> {
  const token = storage.getItem(key);
  if (!token) return undefined;
  try {
    const me = await api<Me>('GET', '/me', { token });
    return { ...me, token };
  } catch (error) {
    // Expired or unknown (e.g. a guest from before a server restart).
    if (error instanceof ApiError && error.status === 401) storage.removeItem(key);
    return undefined;
  }
}

/** Who a saved token belongs to (a login first), or 'none' if there is no valid saved token. */
async function restoreSession(): Promise<Session> {
  return (
    (await check(localStorage, USER_TOKEN_KEY)) ??
    (await check(sessionStorage, GUEST_TOKEN_KEY)) ?? { kind: 'none' }
  );
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session>({ kind: 'loading' });

  useEffect(() => {
    let cancelled = false;
    restoreSession().then((restored) => {
      if (!cancelled) setSession(restored);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const startUserSession = useCallback(({ user, token }: AuthResult) => {
    localStorage.setItem(USER_TOKEN_KEY, token);
    sessionStorage.removeItem(GUEST_TOKEN_KEY); // a logged-in user is no longer a guest
    setSession({ kind: 'user', user, token });
  }, []);

  const login = useCallback(
    async (login: string, password: string) => {
      startUserSession(await api<AuthResult>('POST', '/auth/login', { body: { login, password } }));
    },
    [startUserSession],
  );

  const signup = useCallback(
    async (username: string, email: string, password: string) => {
      startUserSession(
        await api<AuthResult>('POST', '/auth/signup', { body: { username, email, password } }),
      );
    },
    [startUserSession],
  );

  const playAsGuest = useCallback(async () => {
    const { token, ...guest } = await api<GuestWithToken>('POST', '/guests');
    sessionStorage.setItem(GUEST_TOKEN_KEY, token);
    setSession({ kind: 'guest', guest, token });
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem(USER_TOKEN_KEY);
    sessionStorage.removeItem(GUEST_TOKEN_KEY);
    setSession({ kind: 'none' });
  }, []);

  const value = useMemo<SessionActions>(
    () => ({ session, login, signup, playAsGuest, logout }),
    [session, login, signup, playAsGuest, logout],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}
