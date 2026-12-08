/**
 * Sign-up form: username, email, password. The server checks the rules and its messages are
 * shown next to the fields; the browser only checks that the two passwords match.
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

type FieldName = 'username' | 'email' | 'password' | 'confirm';

export default function SignupPage() {
  const { session, signup, playAsGuest } = useSession();
  const navigate = useNavigate();
  const returnTo = useReturnTo();

  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<FieldName, string>>>({});

  if (session.kind === 'loading') return <p className="text-stone-400">Loading…</p>;
  if (session.kind !== 'none') return <Navigate to={returnTo} replace />;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(undefined);
    setFieldErrors({});

    if (password !== confirm) {
      setFieldErrors({ confirm: 'The passwords do not match' });
      return;
    }

    setBusy(true);
    try {
      await signup(username, email, password);
      navigate(returnTo, { replace: true });
    } catch (e) {
      setBusy(false);
      if (!(e instanceof ApiError)) {
        setError('Something went wrong. Please try again.');
      } else if (e.code === 'USERNAME_TAKEN') {
        setFieldErrors({ username: e.message });
      } else if (e.code === 'EMAIL_TAKEN') {
        setFieldErrors({ email: e.message });
      } else if (e.code === 'VALIDATION_ERROR') {
        setFieldErrors(e.fieldErrors);
      } else {
        setError(e.message);
      }
    }
  }

  // A visitor who came from a game link can still skip signing up and join as a guest.
  async function onPlayAsGuest() {
    setBusy(true);
    setError(undefined);
    try {
      await playAsGuest();
      navigate(returnTo, { replace: true });
    } catch (e) {
      setBusy(false);
      setError(e instanceof ApiError ? e.message : 'Something went wrong. Please try again.');
    }
  }

  const keepReturnTo: ReturnTo = { from: returnTo };
  const gameId = invitedGameId(returnTo);

  return (
    <AuthCard title="Sign up">
      {gameId && (
        <InviteNote gameId={gameId}>You'll join it as soon as your account is created.</InviteNote>
      )}
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <Field
          id="username"
          label="Username"
          autoComplete="username"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          error={fieldErrors.username}
          required
        />
        <Field
          id="email"
          label="Email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={fieldErrors.email}
          required
        />
        <Field
          id="password"
          label="Password (at least 8 characters)"
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={fieldErrors.password}
          required
        />
        <Field
          id="confirm"
          label="Repeat password"
          type="password"
          autoComplete="new-password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          error={fieldErrors.confirm}
          required
        />
        <FormError>{error}</FormError>
        <PrimaryButton type="submit" busy={busy}>
          {busy ? 'Creating account…' : 'Create account'}
        </PrimaryButton>
      </form>

      <p className="text-center text-sm text-stone-400">
        Already have an account?{' '}
        <Link to="/" state={keepReturnTo} className="text-amber-400 underline">
          Log in
        </Link>
      </p>

      {gameId && (
        <SecondaryButton type="button" busy={busy} onClick={() => void onPlayAsGuest()}>
          Play as guest instead
        </SecondaryButton>
      )}
    </AuthCard>
  );
}
