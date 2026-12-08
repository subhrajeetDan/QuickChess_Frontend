/**
 * The shapes the QuickChess backend sends and accepts.
 *
 * COPIED from the backend (../QuickChess_Backend; keep in sync by hand):
 *   src/game/types.ts                → game types
 *   src/realtime/protocol.ts         → WebSocket messages
 *   src/services/guests.service.ts   → Guest
 *   src/services/auth.service.ts     → User, AuthResult
 * Dates arrive as ISO strings (JSON has no Date type).
 */

export type Color = 'white' | 'black';

export type GameStatus = 'waiting' | 'active' | 'finished';

export type GameEndReason =
  | 'checkmate'
  | 'resignation'
  | 'timeout'
  /** White didn't play the opening move within 60 s: White loses. */
  | 'no_first_move'
  /** A player was disconnected for 1 minute: they lose. */
  | 'disconnected'
  | 'stalemate'
  | 'insufficient_material'
  | 'threefold_repetition'
  | 'fifty_move_rule'
  | 'draw_agreed';

export interface GameResult {
  /** null = a draw (see `reason`). */
  winner: Color | null;
  reason: GameEndReason;
}

/** Clocks as sent by the server: time left at the moment the message was created. */
export interface ClockView {
  whiteMs: number;
  blackMs: number;
  running: Color | null;
}

export type PlayerKind = 'guest' | 'user';

export interface Player {
  /** The guest's guestId, or the user's account id. */
  playerId: string;
  /** "Guest-4821", or the user's username. */
  name: string;
  kind: PlayerKind;
}

/** What the creator asks for; 'random' is decided by the server. */
export type ColorChoice = Color | 'random';

export interface TimeControl {
  initialMs: number;
  incrementMs: number;
}

export type Square = string;

export type PromotionPiece = 'q' | 'r' | 'b' | 'n';

export interface PlayedMove {
  color: Color;
  from: Square;
  to: Square;
  promotion?: PromotionPiece;
  san: string;
  /** The mover's clock right after the move (increment included). */
  clockMsLeft: number;
}

export interface GameView {
  gameId: string;
  status: GameStatus;
  white: Player | null;
  black: Player | null;
  timeControl: TimeControl;
  fen: string;
  turn: Color;
  moves: PlayedMove[];
  clock: ClockView;
  /** Time left for White's opening move (or lose); null when not applicable. */
  firstMoveMsLeft: number | null;
  /**
   * Per player: time left to come back (or lose); null while there. Away = no connection:
   * tab closed, network lost, or the game page hidden (another tab or app) during the game.
   */
  disconnectMsLeft: { white: number | null; black: number | null };
  drawOffer: Color | null;
  result: GameResult | null;
  rematch: RematchState;
  /** The game this one is a rematch of; null if it isn't one. */
  rematchOf: string | null;
  createdAt: string;
  startedAt: string | null;
  endedAt: string | null;
}

/** After the end: an offer to play again; accepted → a new game with colors swapped. */
export interface RematchState {
  offeredBy: Color | null;
  declinedBy: Color | null;
  /** The new game's id once accepted; both browsers go there. */
  nextGameId: string | null;
  /**
   * The rematch window is over (1 minute passed, or a player left): no more offers. The game
   * is gone from the server's memory; saved games are in Past games.
   */
  closed: boolean;
}

/** GET /me/games: your games waiting for an opponent or in progress, newest first. */
export interface GameSummary {
  gameId: string;
  status: GameStatus;
  yourColor: Color;
  /** null while nobody has joined. */
  opponent: Player | null;
  movesPlayed: number;
  createdAt: string;
}

/** A player of a saved game (a guest's id is not saved). */
export interface SavedPlayer {
  name: string;
  kind: PlayerKind;
}

/** A game's result from your side. */
export type Outcome = 'win' | 'loss' | 'draw';

/** The Past games filter. */
export type ResultFilter = 'all' | Outcome;

/** GET /me/past-games: one finished game, from your side. */
export interface PastGameSummary {
  gameId: string;
  yourColor: Color;
  opponent: SavedPlayer;
  result: GameResult;
  outcome: Outcome;
  movesPlayed: number;
  /** Moves are saved only when both players had accounts. */
  hasMoves: boolean;
  endedAt: string;
}

/** GET /me/past-games: one page (20 games), newest first. */
export interface PastGamesPage {
  games: PastGameSummary[];
  /** 1-based. */
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

/** GET /me/past-games/:id: a saved game with its moves, for the replay. */
export interface PastGame {
  gameId: string;
  white: SavedPlayer;
  black: SavedPlayer;
  yourColor: Color;
  result: GameResult;
  outcome: Outcome;
  timeControl: TimeControl;
  /** The clocks when the game ended. */
  finalClock: { whiteMs: number; blackMs: number };
  finalFen: string;
  movesPlayed: number;
  /** Empty when the moves weren't saved (a game against a guest). */
  moves: PlayedMove[];
  rematchOf: string | null;
  createdAt: string;
  startedAt: string;
  endedAt: string;
}

/** GET /me/stats: an account's results over its saved games. */
export interface PlayerStats {
  played: number;
  wins: number;
  losses: number;
  draws: number;
}

/** POST /games and POST /games/:id/join also say which side the caller plays. */
export type GameWithColor = GameView & { yourColor: Color };

export interface Guest {
  guestId: string;
  name: string;
  createdAt: string;
}

/** POST /guests: the guest plus its secret token (returned only this once). */
export type GuestWithToken = Guest & { token: string };

/** An account as the backend returns it (never the password hash). */
export interface User {
  id: string;
  username: string;
  email: string;
  createdAt: string;
}

/** GET /me: who a token belongs to. */
export type Me = { kind: 'user'; user: User } | { kind: 'guest'; guest: Guest };

/** POST /auth/signup and POST /auth/login. */
export interface AuthResult {
  user: User;
  /** Login token: send as `Authorization: Bearer <token>`. Valid for 7 days. */
  token: string;
}

/** The backend's error body for every failed HTTP request. */
export interface ErrorBody {
  error: { code: string; message: string; details?: unknown; requestId?: string };
}

// ── WebSocket messages ───────────────────────────────────────────────────────

export type ClientMessage =
  | { type: 'auth'; token: string }
  | { type: 'enter_game'; gameId: string }
  | { type: 'move'; gameId: string; from: Square; to: Square; promotion?: PromotionPiece }
  | { type: 'resign'; gameId: string }
  | { type: 'offer_draw'; gameId: string }
  | { type: 'accept_draw'; gameId: string }
  | { type: 'decline_draw'; gameId: string }
  | { type: 'offer_rematch'; gameId: string }
  | { type: 'accept_rematch'; gameId: string }
  | { type: 'decline_rematch'; gameId: string };

export type ServerMessage =
  | { type: 'authenticated'; player: Player }
  | { type: 'game_state'; game: GameView; yourColor: Color }
  | { type: 'opponent_presence'; connected: boolean }
  | { type: 'error'; code: string; message: string; details?: unknown };

/** Close codes the server uses on the WebSocket. */
export const CLOSE_CODES = {
  SERVER_SHUTDOWN: 1001,
  AUTH_FAILED: 4401,
  AUTH_TIMEOUT: 4408,
} as const;
