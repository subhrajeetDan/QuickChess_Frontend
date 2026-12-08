/**
 * "Your current games" in the lobby: games waiting for an opponent or in progress, to get back
 * to them (e.g. after closing the tab). Finished games are on the Past games page.
 */
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { listMyCurrentGames } from '../api/games.ts';
import type { GameSummary } from '../api/types.ts';

export function CurrentGames({ token }: { token: string }) {
  const [games, setGames] = useState<GameSummary[]>();

  useEffect(() => {
    let cancelled = false;
    listMyCurrentGames(token).then(
      (list) => {
        if (!cancelled) setGames(list);
      },
      () => {
        if (!cancelled) setGames([]); // the list is a convenience; the lobby works without it
      },
    );
    return () => {
      cancelled = true;
    };
  }, [token]);

  if (!games || games.length === 0) return null;

  return (
    <div className="space-y-3">
      <h2 className="text-lg font-semibold">Your current games</h2>
      <ul className="divide-y divide-stone-700 overflow-hidden rounded-xl border border-stone-700">
        {games.map((game) => (
          <li key={game.gameId}>
            <Link
              to={`/game/${game.gameId}`}
              className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-stone-800"
            >
              <span className="text-xl leading-none">{game.yourColor === 'white' ? '♔' : '♚'}</span>
              <span className="min-w-40">
                vs{' '}
                {game.opponent ? (
                  <>
                    <span className="font-medium">{game.opponent.name}</span>
                    {game.opponent.kind === 'guest' && (
                      <span className="text-stone-500"> (guest)</span>
                    )}
                  </>
                ) : (
                  <span className="italic text-stone-500">nobody yet</span>
                )}
              </span>
              {game.status === 'waiting' ? (
                <span className="text-amber-300">Waiting for an opponent</span>
              ) : (
                <span className="text-green-400">In progress · {game.movesPlayed} moves</span>
              )}
              <span className="ml-auto font-mono text-xs text-stone-500">{game.gameId}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
