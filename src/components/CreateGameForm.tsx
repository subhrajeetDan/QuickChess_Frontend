/**
 * "New game": choose a color (White / Random / Black), then Create game → /game/<new ID>.
 * Used in the lobby, and on a finished game's page after "View board" (so the next game can be
 * started without going through the lobby).
 */
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { createGame, gameErrorMessage } from '../api/games.ts';
import { ApiError } from '../api/http.ts';
import type { ColorChoice } from '../api/types.ts';
import { FormError, PrimaryButton } from './forms.tsx';

const COLOR_OPTIONS: { value: ColorChoice; label: string; piece: string }[] = [
  { value: 'white', label: 'White', piece: '♔' },
  { value: 'random', label: 'Random', piece: '?' },
  { value: 'black', label: 'Black', piece: '♚' },
];

export function CreateGameForm(props: {
  token: string;
  /** The token was rejected (expired login, guest from before a server restart). */
  onAuthFailed(): void;
}) {
  const { token, onAuthFailed } = props;
  const navigate = useNavigate();
  const [color, setColor] = useState<ColorChoice>('random');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string>();

  async function onCreate() {
    setCreating(true);
    setError(undefined);
    try {
      const game = await createGame(token, color);
      navigate(`/game/${game.gameId}`);
    } catch (caught) {
      setCreating(false);
      if (caught instanceof ApiError && caught.status === 401) onAuthFailed();
      else if (caught instanceof ApiError) setError(gameErrorMessage(caught.code, caught.message));
      else setError('Something went wrong. Please try again.');
    }
  }

  return (
    <div className="space-y-4 rounded-xl border border-stone-700 bg-stone-950/40 p-6">
      <h2 className="text-lg font-semibold">New game</h2>
      <fieldset className="space-y-2">
        <legend className="text-sm text-stone-300">Play as</legend>
        <div className="grid grid-cols-3 gap-2">
          {COLOR_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={color === option.value}
              onClick={() => setColor(option.value)}
              className={`rounded-md border px-3 py-3 text-center ${
                color === option.value
                  ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                  : 'border-stone-600 hover:bg-stone-800'
              }`}
            >
              <span className="block text-2xl leading-none">{option.piece}</span>
              <span className="mt-1 block text-sm">{option.label}</span>
            </button>
          ))}
        </div>
      </fieldset>
      <FormError>{error}</FormError>
      <PrimaryButton type="button" busy={creating} onClick={() => void onCreate()}>
        {creating ? 'Creating…' : 'Create game'}
      </PrimaryButton>
      <p className="text-xs text-stone-500">
        You get a game ID and a link to send to your opponent.
      </p>
    </div>
  );
}
