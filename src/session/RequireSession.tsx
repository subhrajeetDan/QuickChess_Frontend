/**
 * Wraps pages that need a player (user or guest). Without one, it sends the visitor to the
 * login screen and remembers where they wanted to go. Only a shared game link is honoured
 * afterwards (see useReturnTo): log in, sign up or "Play as guest" → that game; anything
 * else → the lobby.
 */
import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import { useSession, type ReturnTo } from './session.ts';

export function RequireSession({ children }: { children: ReactNode }) {
  const { session } = useSession();
  const location = useLocation();

  if (session.kind === 'loading') return <p className="text-stone-400">Loading…</p>;
  if (session.kind === 'none') {
    const state: ReturnTo = { from: location.pathname + location.search };
    return <Navigate to="/" replace state={state} />;
  }
  return children;
}
