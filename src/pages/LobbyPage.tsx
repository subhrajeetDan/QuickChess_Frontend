/**
 * The lobby: create a game (choosing a color) or join one by its ID (or a pasted game link).
 * Both lead to /game/<ID>. Below: your games in progress. Finished games and the win/loss
 * record are on Past games (header link). Works for logged-in users and guests alike.
 */
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { extractGameId, gameErrorMessage, joinGame } from '../api/games.ts';
import { ApiError } from '../api/http.ts';
import { CreateGameForm } from '../components/CreateGameForm.tsx';
import { FormError, PrimaryButton } from '../components/forms.tsx';
import { displayName, useSession } from '../session/session.ts';
import { CurrentGames } from './CurrentGames.tsx';

export default function LobbyPage() {
  const { session, logout } = useSession();
  const navigate = useNavigate();
  const token = session.kind === 'user' || session.kind === 'guest' ? session.token : '';

  const [joinInput, setJoinInput] = useState('');
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string>();

  /** A rejected token (expired login, guest from before a server restart): log in again. */
  function handleError(error: unknown, show: (message: string) => void) {
    if (error instanceof ApiError && error.status === 401) {
      logout(); // RequireSession then shows the login screen
      return;
    }
    if (error instanceof ApiError) show(gameErrorMessage(error.code, error.message));
    else show('Something went wrong. Please try again.');
  }

  async function onJoin(event: FormEvent) {
    event.preventDefault();
    setJoinError(undefined);

    const gameId = extractGameId(joinInput);
    if (!gameId) {
      setJoinError('Enter an 8-character game ID, or paste the game link.');
      return;
    }

    setJoining(true);
    try {
      await joinGame(token, gameId); // check now, so errors show here in the lobby
      navigate(`/game/${gameId}`);
    } catch (error) {
      handleError(error, setJoinError);
      setJoining(false);
    }
  }

  return (
    <section className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold">Lobby</h1>
        <p className="text-stone-400">
          Playing as <span className="font-semibold text-stone-100">{displayName(session)}</span>
          {session.kind === 'guest' && ' (guest)'}. Games are 10 minutes per player.
        </p>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <CreateGameForm token={token} onAuthFailed={logout} />

        {/* ── Join ───────────────────────────────────────────────────────── */}
        <form
          onSubmit={onJoin}
          noValidate
          className="space-y-4 rounded-xl border border-stone-700 bg-stone-950/40 p-6"
        >
          <h2 className="text-lg font-semibold">Join a game</h2>
          <div className="space-y-1">
            <label htmlFor="gameId" className="block text-sm text-stone-300">
              Game ID or link
            </label>
            <input
              id="gameId"
              value={joinInput}
              onChange={(e) => setJoinInput(e.target.value)}
              placeholder="e.g. k7Fq2xPa"
              autoComplete="off"
              spellCheck={false}
              className="w-full rounded-md border border-stone-600 bg-stone-800 px-3 py-2 font-mono text-stone-100 outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>
          <FormError>{joinError}</FormError>
          <PrimaryButton type="submit" busy={joining}>
            {joining ? 'Joining…' : 'Join game'}
          </PrimaryButton>
        </form>
      </div>

      <CurrentGames token={token} />
    </section>
  );
}
