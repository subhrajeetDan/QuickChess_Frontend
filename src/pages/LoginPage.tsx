/**
 * The first screen for someone not logged in: log in, go to sign-up, or play as a guest.
 * Already logged in (or a guest in this tab) → straight on to the lobby.
 */
import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import { ApiError } from '../api/http.ts';
import {
  AuthCard,
  Field,
  FormError,
  InviteNote,
  PrimaryButton,
  SecondaryButton,
} from '../components/forms.tsx';
import { invitedGameId, useReturnTo, useSession, type ReturnTo } from '../session/session.ts';

export default function LoginPage() {
  const { session, login, playAsGuest } = useSession();
  const navigate = useNavigate();
  const returnTo = useReturnTo();

  const [loginName, setLoginName] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState<'login' | 'guest' | undefined>();
  const [error, setError] = useState<string>();

  if (session.kind === 'loading') return <p className="text-stone-400">Loading…</p>;
  if (session.kind !== 'none') return <Navigate to={returnTo} replace />;

  async function run(kind: 'login' | 'guest', action: () => Promise<void>) {
    setBusy(kind);
    setError(undefined);
    try {
      await action();
      navigate(returnTo, { replace: true });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong. Please try again.');
      setBusy(undefined);
    }
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void run('login', () => login(loginName, password));
  }

  // Keep the "where to go afterwards" when switching to the sign-up form.
  const keepReturnTo: ReturnTo = { from: returnTo };
  const gameId = invitedGameId(returnTo);

  return (
    <AuthCard title="Log in">
      {gameId && (
        <InviteNote gameId={gameId}>Log in, sign up, or play as a guest to join it.</InviteNote>
      )}
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <Field
          id="login"
          label="Username or email"
          autoComplete="username"
          value={loginName}
          onChange={(e) => setLoginName(e.target.value)}
          required
        />
        <Field
          id="password"
          label="Password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />
        <FormError>{error}</FormError>
        <PrimaryButton type="submit" busy={busy !== undefined}>
          {busy === 'login' ? 'Logging in…' : 'Log in'}
        </PrimaryButton>
      </form>

      <p className="text-center text-sm text-stone-400">
        No account?{' '}
        <Link to="/signup" state={keepReturnTo} className="text-amber-400 underline">
          Sign up
        </Link>
      </p>

      <div className="flex items-center gap-3 text-xs text-stone-500">
        <span className="h-px flex-1 bg-stone-700" />
        or
        <span className="h-px flex-1 bg-stone-700" />
      </div>

      <SecondaryButton
        type="button"
        busy={busy !== undefined}
        onClick={() => void run('guest', playAsGuest)}
      >
        {busy === 'guest' ? 'Starting…' : 'Play as guest'}
      </SecondaryButton>
    </AuthCard>
  );
}
