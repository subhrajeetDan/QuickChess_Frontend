/**
 * Who is using the app: nobody yet, a logged-in user, or a guest.
 *
 * Provided by <SessionProvider> (SessionProvider.tsx); read it anywhere with useSession().
 */
import { createContext, useContext } from 'react';
import { useLocation } from 'react-router';
import type { Guest, User } from '../api/types.ts';

export type Session =
  /** Checking a saved token with the server (first moments after the page opens). */
  | { kind: 'loading' }
  /** Not logged in and not a guest: the login screen is shown. */
  | { kind: 'none' }
  | { kind: 'user'; user: User; token: string }
  | { kind: 'guest'; guest: Guest; token: string };

export interface SessionActions {
  session: Session;
  /** `login` is a username or an email. Throws ApiError on failure. */
  login(login: string, password: string): Promise<void>;
  /** Throws ApiError on failure (e.g. USERNAME_TAKEN, VALIDATION_ERROR). */
  signup(username: string, email: string, password: string): Promise<void>;
  /** Creates a guest player. Throws ApiError on failure. */
  playAsGuest(): Promise<void>;
  /** Forget the saved token (user or guest) and go back to "nobody". */
  logout(): void;
}

export const SessionContext = createContext<SessionActions | undefined>(undefined);

export function useSession(): SessionActions {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession() must be used inside <SessionProvider>');
  return value;
}

/** Router state carrying the page to return to after logging in (see RequireSession). */
export interface ReturnTo {
  from?: string;
}

const GAME_PATH = /^\/game\/([A-Za-z0-9]+)$/;

/**
 * Where to go after logging in, signing up or choosing "Play as guest": a shared game link
 * the visitor opened (so they join that game), otherwise the lobby. Other remembered pages
 * (Past games, a replay) are ignored on purpose: a fresh login always starts in the lobby.
 */
export function useReturnTo(): string {
  const state = useLocation().state as ReturnTo | null;
  const from = state?.from;
  return from && GAME_PATH.test(from) ? from : '/lobby';
}

/** The game ID if `returnTo` is a shared game link, else undefined. */
export function invitedGameId(returnTo: string): string | undefined {
  return GAME_PATH.exec(returnTo)?.[1];
}

/** The name to show for the current player. */
export function displayName(session: Session): string | undefined {
  if (session.kind === 'user') return session.user.username;
  if (session.kind === 'guest') return session.guest.name;
  return undefined;
}
