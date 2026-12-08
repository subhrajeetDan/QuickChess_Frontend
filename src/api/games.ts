/**
 * Game calls to the backend. The token is the current session's (guest or login token).
 */
import { api } from './http.ts';
import type {
  ColorChoice,
  GameSummary,
  GameWithColor,
  PastGame,
  PastGamesPage,
  PlayerStats,
  ResultFilter,
} from './types.ts';

/** Create a game with yourself in the chosen seat. */
export function createGame(token: string, color: ColorChoice): Promise<GameWithColor> {
  return api<GameWithColor>('POST', '/games', { token, body: { color } });
}

/**
 * Take the empty seat. Harmless if you are already in the game (the creator opening their own
 * link, a refresh): the game comes back unchanged with your color.
 */
export function joinGame(token: string, gameId: string): Promise<GameWithColor> {
  return api<GameWithColor>('POST', `/games/${encodeURIComponent(gameId)}/join`, { token });
}

/**
 * Cancel your game while nobody has joined it (you're leaving the page). Its link stops
 * working. ApiError GAME_NOT_WAITING if the opponent joined in the meantime.
 */
export function cancelGame(token: string, gameId: string): Promise<void> {
  return api<void>('DELETE', `/games/${encodeURIComponent(gameId)}`, { token });
}

// Same characters as the backend's game ids (no look-alikes such as 0/O, 1/l/I).
const GAME_ID = /[23456789A-HJ-NP-Za-km-z]{8}/;

/**
 * The game id in what the user typed or pasted: the id itself, or a whole game link
 * (http://localhost:5173/game/AbCd2345). Undefined if there is none.
 */
export function extractGameId(input: string): string | undefined {
  const text = input.trim();
  const fromLink = /\/game\/([^/?#\s]+)/.exec(text)?.[1];
  const candidate = fromLink ?? text;
  return candidate.length === 8 && GAME_ID.test(candidate) ? candidate : undefined;
}

/** Turn a game error code into a sentence for the player. */
export function gameErrorMessage(code: string, fallback: string): string {
  switch (code) {
    case 'GAME_NOT_FOUND':
      return 'There is no live game with this ID. A finished game stays here for 1 minute (less if a player leaves), and games nobody joins are removed after 30 minutes. Finished games with an account are in Past games.';
    case 'GAME_FULL':
      return 'This game already has two players.';
    default:
      return fallback;
  }
}

/** Your games waiting for an opponent or in progress, newest first. */
export function listMyCurrentGames(token: string): Promise<GameSummary[]> {
  return api<GameSummary[]>('GET', '/me/games', { token });
}

/** One page of your finished games (accounts only), newest first. */
export function listPastGames(
  token: string,
  options: { result: ResultFilter; page: number },
): Promise<PastGamesPage> {
  const query = new URLSearchParams({ result: options.result, page: String(options.page) });
  return api<PastGamesPage>('GET', `/me/past-games?${query.toString()}`, { token });
}

/** One of your finished games with its moves (accounts only; 404 if you didn't play in it). */
export function getPastGame(token: string, gameId: string): Promise<PastGame> {
  return api<PastGame>('GET', `/me/past-games/${encodeURIComponent(gameId)}`, { token });
}

/** Your wins / losses / draws over your saved games. Accounts only (a guest gets 403). */
export function getMyStats(token: string): Promise<PlayerStats> {
  return api<PlayerStats>('GET', '/me/stats', { token });
}
