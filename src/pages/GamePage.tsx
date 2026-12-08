/**
 * The game page.
 *
 * 1. Join over HTTP (POST /games/:id/join). That seats a new opponent, and is harmless for
 *    someone already in the game (the creator, a refresh), so a shared link works the same for
 *    both players. Errors (no such game, game full) are shown here.
 * 2. Then the live part (<LiveGame>): a WebSocket connection to the game's room. Every change
 *    (opponent joined, moves, clocks, the end) arrives by itself; no reloading.
 */
import { Chess } from 'chess.js';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useBlocker, useNavigate, useParams } from 'react-router';
import { cancelGame, gameErrorMessage, getPastGame, joinGame } from '../api/games.ts';
import { ApiError } from '../api/http.ts';
import type { Color, GameResult, GameView, Player, PromotionPiece } from '../api/types.ts';
import {
  clockMsLeft,
  firstMoveMsLeft,
  formatClock,
  disconnectMsLeft,
  useNow,
} from '../game/clock.ts';
import { GameBoard } from '../game/GameBoard.tsx';
import {
  actionErrorText,
  resultHeadline,
  resultReason,
  statusText,
  youAreInCheck,
} from '../game/gameText.ts';
import { MoveReplay } from '../game/MoveReplay.tsx';
import { clocksAt, useReplay } from '../game/replay.ts';
import { playSound, setMuted, useMuted } from '../game/sounds.ts';
import { useGameSocket, type GameSnapshot } from '../game/useGameSocket.ts';
import { Confetti } from '../components/Confetti.tsx';
import { CreateGameForm } from '../components/CreateGameForm.tsx';
import { useSession } from '../session/session.ts';

type Load =
  | { state: 'loading' }
  | { state: 'error'; message: string }
  | { state: 'ready'; snapshot: GameSnapshot };

/**
 * A fresh page for each game id: going from a finished game to its rematch (/game/A →
 * /game/B) starts again from "Opening game…", with new state, connection and sounds.
 */
export default function GameRoute() {
  const { gameId = '' } = useParams();
  return <GamePage key={gameId} gameId={gameId} />;
}

function GamePage({ gameId }: { gameId: string }) {
  const { session, logout } = useSession();
  const token = session.kind === 'user' || session.kind === 'guest' ? session.token : '';
  const [load, setLoad] = useState<Load>({ state: 'loading' });

  const navigate = useNavigate();
  const isAccount = session.kind === 'user';

  useEffect(() => {
    let cancelled = false;
    joinGame(token, gameId).then(
      ({ yourColor, ...game }) => {
        if (!cancelled) {
          setLoad({
            state: 'ready',
            snapshot: { game, yourColor, receivedAt: performance.now() },
          });
        }
      },
      async (error: unknown) => {
        if (cancelled) return;
        if (error instanceof ApiError && error.status === 401) {
          logout(); // token rejected: back to the login screen, then here again
        } else if (error instanceof ApiError) {
          // Not live any more (the rematch time is over): if it's one of this account's saved
          // games, show its replay instead.
          if (error.code === 'GAME_NOT_FOUND' && isAccount) {
            const saved = await getPastGame(token, gameId).catch(() => undefined);
            if (cancelled) return;
            if (saved) {
              navigate(`/past-games/${gameId}`, { replace: true });
              return;
            }
          }
          setLoad({ state: 'error', message: gameErrorMessage(error.code, error.message) });
        } else {
          setLoad({ state: 'error', message: 'Something went wrong. Please try again.' });
        }
      },
    );
    return () => {
      cancelled = true;
    };
  }, [token, gameId, logout, isAccount, navigate]);

  if (load.state === 'loading') return <p className="text-stone-400">Opening game…</p>;

  if (load.state === 'error') {
    return (
      <section className="space-y-4">
        <h1 className="text-2xl font-semibold">
          Game <span className="font-mono">{gameId}</span>
        </h1>
        <p className="rounded-md bg-red-950 px-3 py-2 text-red-300">{load.message}</p>
      </section>
    );
  }

  return <LiveGame gameId={gameId} token={token} initial={load.snapshot} onAuthFailed={logout} />;
}

// ── Leaving a game nobody has joined ─────────────────────────────────────────

/**
 * While your game waits for an opponent, leaving the page in the app (the browser's Back
 * button, a link, the logo) asks first. "Cancel game and leave" cancels the game on the server
 * (DELETE /games/:id, so the shared link stops working) and then leaves; "Stay" stays.
 *
 * Closing the tab or reloading can't show this (browsers only allow their own generic
 * prompt); such a game is removed after 30 minutes if nobody joins.
 */
function LeaveWaitingGameGuard(props: { gameId: string; token: string; waiting: boolean }) {
  const { gameId, token, waiting } = props;
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      waiting && currentLocation.pathname !== nextLocation.pathname,
  );
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();

  // The opponent joined while the question was open: nothing to cancel any more.
  useEffect(() => {
    if (!waiting && blocker.state === 'blocked') blocker.reset();
  }, [waiting, blocker]);

  if (blocker.state !== 'blocked') return null;

  function stay() {
    setProblem(undefined);
    blocker.reset?.();
  }

  async function cancelAndLeave() {
    setBusy(true);
    setProblem(undefined);
    try {
      await cancelGame(token, gameId);
      blocker.proceed?.();
    } catch (error) {
      if (error instanceof ApiError && error.code === 'GAME_NOT_FOUND') {
        blocker.proceed?.(); // already gone: nothing to cancel
      } else if (error instanceof ApiError && error.code === 'GAME_NOT_WAITING') {
        blocker.reset?.(); // the opponent has just joined: stay and play
      } else {
        setProblem('Could not cancel the game. Check your connection and try again.');
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="leave-title"
        aria-describedby="leave-text"
        className="w-full max-w-sm space-y-4 rounded-xl border border-stone-700 bg-stone-900 p-5"
      >
        <h2 id="leave-title" className="text-lg font-semibold">
          Leave and cancel this game?
        </h2>
        <p id="leave-text" className="text-sm text-stone-300">
          Nobody has joined yet. If you leave now, the game is cancelled and the link you shared
          will stop working.
        </p>
        {problem && (
          <p role="alert" className="rounded-md bg-red-950 px-3 py-2 text-sm text-red-300">
            {problem}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <button
            type="button"
            onClick={stay}
            disabled={busy}
            className="rounded-md border border-stone-600 px-3 py-1.5 text-sm hover:bg-stone-800"
          >
            Stay and wait
          </button>
          <button
            type="button"
            onClick={() => void cancelAndLeave()}
            disabled={busy}
            className="rounded-md bg-red-700 px-3 py-1.5 text-sm font-semibold hover:bg-red-600 disabled:opacity-60"
          >
            {busy ? 'Cancelling…' : 'Cancel game and leave'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── The live game ────────────────────────────────────────────────────────────

/** A move shown on the board before the server confirms it (see `displayFen`). */
interface PendingMove {
  fen: string;
  /** Number of moves in the game when it was made. */
  base: number;
  /** performance.now() when it was sent. */
  at: number;
}

function LiveGame(props: {
  gameId: string;
  token: string;
  initial: GameSnapshot;
  onAuthFailed(): void;
}) {
  const socket = useOneShotActions(useGameSocket(props));
  const { game, yourColor, receivedAt } = socket.snapshot;
  const opponentColor: Color = yourColor === 'white' ? 'black' : 'white';

  const [pending, setPending] = useState<PendingMove>();
  const [confirmResign, setConfirmResign] = useState(false);
  const [resultClosed, setResultClosed] = useState(false);

  // Did the game end while this page was open? Then: sound and (for the winner) confetti.
  // Opening an already finished game (e.g. from "Your recent games") stays quiet.
  const [openedStatus] = useState(game.status);
  const endedLive = openedStatus !== 'finished' && game.status === 'finished';
  const youWon = game.result?.winner === yourColor;

  useGameSounds(game, yourColor);

  // Rematch accepted (by either player) while this page is open → go to the new game.
  // An old game opened later that already had a rematch shows a link instead.
  const navigate = useNavigate();
  const [openedNextGameId] = useState(game.rematch.nextGameId);
  const nextGameId = game.rematch.nextGameId;
  useEffect(() => {
    if (nextGameId && nextGameId !== openedNextGameId) navigate(`/game/${nextGameId}`);
  }, [nextGameId, openedNextGameId, navigate]);

  const ticking = game.status === 'active';
  const now = useNow(ticking);

  // The latest refused action, until the next state from the server.
  const error = socket.error && socket.error.at > receivedAt ? socket.error : undefined;

  // A move is shown at once (as the board already shows it after a drag). It is replaced by the
  // server's position as soon as that arrives, and dropped if the server refuses the move.
  const pendingIsCurrent =
    pending && pending.base === game.moves.length && !(error && error.at > pending.at);
  const displayFen = pendingIsCurrent ? pending.fen : game.fen;

  const myTurn = game.status === 'active' && game.turn === yourColor && !pendingIsCurrent;
  const last = game.moves.at(-1);

  // After the end, "View board" closes the result panel: then the moves can be stepped
  // through under the board, as in a past game's replay.
  const reviewing = game.status === 'finished' && resultClosed;
  const replay = useReplay(game.moves, game.fen, reviewing);
  const clockOf = (color: Color) =>
    reviewing
      ? clocksAt(
          game.moves,
          game.timeControl.initialMs,
          {
            white: clockMsLeft(game, 'white', receivedAt, now),
            black: clockMsLeft(game, 'black', receivedAt, now),
          },
          replay.ply,
        )[color]
      : clockMsLeft(game, color, receivedAt, now);

  function onMove(from: string, to: string, promotion?: PromotionPiece) {
    const fen = fenAfter(game.fen, from, to, promotion);
    if (fen) setPending({ fen, base: game.moves.length, at: performance.now() });
    socket.move(from, to, promotion);
  }

  const firstMoveLeft = firstMoveMsLeft(game, receivedAt, now);

  // Disconnects: the opponent's countdown to come back (or lose).
  const opponentAwayLeft = disconnectMsLeft(game, opponentColor, receivedAt, now);
  const youAreAway = game.status === 'active' && socket.status === 'reconnecting';

  // The opponent offered a draw and it's waiting for your answer.
  const answeringDraw = game.drawOffer === opponentColor;

  const opponentAway = opponentAwayLeft !== undefined;
  useEffect(() => {
    if (opponentAway) playSound('check');
  }, [opponentAway]);

  return (
    <section className="grid gap-6 md:grid-cols-[minmax(0,560px)_minmax(0,1fr)]">
      <LeaveWaitingGameGuard
        gameId={props.gameId}
        token={props.token}
        waiting={game.status === 'waiting'}
      />
      {/* ── Board ─────────────────────────────────────────────────────── */}
      <div className="space-y-3">
        <PlayerBar
          player={game[opponentColor]}
          color={opponentColor}
          ms={clockOf(opponentColor)}
          running={game.clock.running === opponentColor}
          connected={socket.opponentConnected}
          showPresence
        />
        <div className="relative">
          <GameBoard
            fen={reviewing ? replay.fen : displayFen}
            orientation={yourColor}
            canMoveAs={myTurn ? yourColor : null}
            lastMove={reviewing ? replay.lastMove : last && { from: last.from, to: last.to }}
            onMove={onMove}
          />
          {game.status === 'finished' && game.result && !resultClosed && (
            <GameOverPanel
              result={game.result}
              yourColor={yourColor}
              onClose={() => setResultClosed(true)}
            >
              <RematchControls game={game} yourColor={yourColor} socket={socket} />
            </GameOverPanel>
          )}
        </div>
        <PlayerBar
          player={game[yourColor]}
          color={yourColor}
          ms={clockOf(yourColor)}
          running={game.clock.running === yourColor}
          you
        />

        {reviewing && game.moves.length > 0 && (
          <MoveReplay
            moves={game.moves}
            ply={replay.ply}
            lastPly={replay.lastPly}
            onSelect={replay.go}
          />
        )}

        {/* Under the board, where the player is looking: the connection notices. */}
        {opponentAwayLeft !== undefined && (
          <p
            role="alert"
            className="rounded-md bg-amber-500/15 px-3 py-2 text-sm font-semibold text-amber-200"
          >
            {`${cap(opponentColor)} disconnected. Waiting for them to reconnect… (${Math.ceil(
              opponentAwayLeft / 1000,
            )} s)`}
          </p>
        )}
        {youAreAway && (
          <p
            role="alert"
            className="rounded-md bg-red-900/70 px-3 py-2 text-sm font-semibold text-red-100"
          >
            Connection lost. Reconnecting… If you're not back within 1 minute, you lose.
          </p>
        )}
      </div>

      {/* ── Side panel ────────────────────────────────────────────────── */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-xl font-semibold">
            Game <span className="font-mono">{game.gameId}</span>
          </h1>
          <CopyLinkButton />
          <SoundToggle />
          <ConnectionBadge status={socket.status} />
        </div>
        {endedLive && youWon && <Confetti />}

        <p
          className={`rounded-md px-3 py-2 ${
            game.status === 'finished'
              ? 'bg-amber-500/15 font-semibold text-amber-300'
              : youAreInCheck(game, yourColor)
                ? 'bg-red-900/60 font-semibold text-red-200'
                : 'bg-stone-800'
          }`}
        >
          {statusText(game, yourColor)}
        </p>

        {/* After "View board": under the result, Rematch and the New game form (the lobby's),
            so the next game starts from here without going through the lobby. */}
        {reviewing && (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <RematchControls game={game} yourColor={yourColor} socket={socket} />
            </div>
            <CreateGameForm token={props.token} onAuthFailed={props.onAuthFailed} />
          </>
        )}

        {firstMoveLeft !== undefined && (
          <p className="text-sm text-amber-300">
            {game.turn === yourColor
              ? 'Make your first move'
              : `${cap(game.turn)} must make their first move`}{' '}
            within {Math.ceil(firstMoveLeft / 1000)} s, or{' '}
            {game.turn === yourColor ? 'you lose' : 'they lose'}.
          </p>
        )}

        {error && (
          <p role="alert" className="rounded-md bg-red-950 px-3 py-2 text-sm text-red-300">
            {actionErrorText(error.code, error.message)}
          </p>
        )}

        {game.status === 'active' && (
          <div className="space-y-2">
            <DrawControls game={game} yourColor={yourColor} socket={socket} />
            {/* While answering the opponent's draw offer, only Accept / Decline are shown;
                Resign comes back once the offer is answered (or a move ends it). */}
            {answeringDraw ? null : confirmResign ? (
              <div className="flex items-center gap-2">
                <span className="text-sm">Resign this game?</span>
                <button
                  type="button"
                  onClick={() => {
                    socket.resign();
                    setConfirmResign(false);
                  }}
                  className="rounded-md bg-red-700 px-3 py-1 text-sm font-semibold hover:bg-red-600"
                >
                  Yes, resign
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmResign(false)}
                  className="rounded-md border border-stone-600 px-3 py-1 text-sm hover:bg-stone-800"
                >
                  No
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmResign(true)}
                className="rounded-md border border-stone-600 px-3 py-1 text-sm hover:bg-stone-800"
              >
                Resign
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

/** The position after a move, computed locally only to show it at once. */
function fenAfter(fen: string, from: string, to: string, promotion?: PromotionPiece) {
  try {
    const chess = new Chess(fen);
    chess.move({ from, to, ...(promotion && { promotion }) });
    return chess.fen();
  } catch {
    return undefined;
  }
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// ── Small pieces of the page ─────────────────────────────────────────────────

function PlayerBar(props: {
  player: Player | null;
  color: Color;
  ms: number;
  running: boolean;
  you?: boolean;
  connected?: boolean;
  showPresence?: boolean;
}) {
  const { player, color, ms, running, you, connected, showPresence } = props;
  return (
    <div className="flex items-center justify-between rounded-md bg-stone-800 px-3 py-2">
      <div className="flex items-center gap-2">
        <span className="text-xl leading-none">{color === 'white' ? '♔' : '♚'}</span>
        {player ? (
          <span className="font-medium">
            {player.name}
            {player.kind === 'guest' && <span className="text-stone-400"> (guest)</span>}
            {you && <span className="text-stone-400"> — you</span>}
          </span>
        ) : (
          <span className="italic text-stone-400">waiting for opponent…</span>
        )}
        {showPresence && player && connected !== undefined && (
          <span
            title={connected ? 'Connected' : 'Disconnected'}
            className={`inline-block h-2.5 w-2.5 rounded-full ${connected ? 'bg-green-500' : 'bg-stone-500'}`}
          />
        )}
      </div>
      <span
        className={`rounded px-2 py-1 font-mono text-lg tabular-nums ${
          running
            ? ms < 30_000
              ? 'bg-red-600 text-white'
              : 'bg-stone-100 text-stone-900'
            : 'bg-stone-900 text-stone-400'
        }`}
      >
        {formatClock(ms)}
      </span>
    </div>
  );
}

/** Shown over the board when the game ends; "View board" closes it to see the final position. */
function GameOverPanel(props: {
  result: GameResult;
  yourColor: Color;
  onClose(): void;
  /** The rematch controls. */
  children: ReactNode;
}) {
  const { result, yourColor, onClose, children } = props;
  const won = result.winner === yourColor;
  const lost = result.winner !== null && !won;
  return (
    <div
      role="alertdialog"
      aria-label="Game over"
      className="absolute inset-0 z-10 flex items-center justify-center bg-black/55"
    >
      <div className="w-72 space-y-3 rounded-xl bg-stone-800 p-6 text-center shadow-2xl">
        <p
          className={`text-3xl font-bold ${
            won ? 'text-green-400' : lost ? 'text-red-400' : 'text-amber-300'
          }`}
        >
          {resultHeadline(result, yourColor)}
        </p>
        <p className="text-sm text-stone-300">{resultReason(result, yourColor)}</p>
        <div className="flex flex-col items-center gap-2 pt-1">{children}</div>
        <div className="flex justify-center gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-stone-600 px-3 py-2 text-sm hover:bg-stone-700"
          >
            View board
          </button>
          <Link
            to="/lobby"
            className="rounded-md bg-amber-500 px-3 py-2 text-sm font-semibold text-stone-900 hover:bg-amber-400"
          >
            New game
          </Link>
        </div>
      </div>
    </div>
  );
}

/** The requests whose button is disabled from the click until the server's reply. */
type OneShotAction = 'offerDraw' | 'offerRematch';

/**
 * The game socket, where Offer draw and Rematch send at most one request per click: from the
 * click until the server's next reply (a new game state, or an error such as "not
 * connected"), the button is disabled (`waitingFor[action]`). Without this a double click
 * sends two requests and the second is refused (e.g. "You have already offered a draw").
 * The server still checks; this only keeps the page from asking twice.
 */
type Socket = ReturnType<typeof useGameSocket> & { waitingFor: Record<OneShotAction, boolean> };

function useOneShotActions(socket: ReturnType<typeof useGameSocket>): Socket {
  // performance.now() of each button's last click.
  const [clickedAt, setClickedAt] = useState<Partial<Record<OneShotAction, number>>>({});
  const lastReplyAt = Math.max(socket.snapshot.receivedAt, socket.error?.at ?? -Infinity);
  const waiting = (action: OneShotAction) => (clickedAt[action] ?? -Infinity) > lastReplyAt;

  const once = (action: OneShotAction) => () => {
    if (waiting(action)) return; // a second click before the reply: nothing sent
    setClickedAt((before) => ({ ...before, [action]: performance.now() }));
    socket[action]();
  };

  return {
    ...socket,
    offerDraw: once('offerDraw'),
    offerRematch: once('offerRematch'),
    waitingFor: {
      offerDraw: waiting('offerDraw'),
      offerRematch: waiting('offerRematch'),
    },
  };
}

const BUTTON_SMALL = 'rounded-md border border-stone-600 px-3 py-1 text-sm hover:bg-stone-700';
const BUTTON_SMALL_PRIMARY =
  'rounded-md bg-amber-500 px-3 py-1 text-sm font-semibold text-stone-900 hover:bg-amber-400';

/**
 * "Rematch": the same opponent again, colors swapped. Both screens move to the new game.
 * Possible for 1 minute after the end, while both players stay on the game page.
 */
function RematchControls(props: { game: GameView; yourColor: Color; socket: Socket }) {
  const { game, yourColor, socket } = props;
  const { offeredBy, declinedBy, nextGameId, closed } = game.rematch;

  if (nextGameId) {
    return (
      <Link to={`/game/${nextGameId}`} className="text-sm text-amber-400 underline">
        Go to the rematch
      </Link>
    );
  }
  // The rematch window is over (1 minute passed, or a player left the game): the Rematch
  // button just disappears, with no message.
  if (closed) return null;
  if (offeredBy === yourColor) {
    return <p className="text-sm text-stone-300">Rematch offered. Waiting for your opponent…</p>;
  }
  if (offeredBy !== null) {
    return (
      <div className="flex flex-wrap items-center justify-center gap-2">
        <span className="text-sm text-amber-200">Your opponent wants a rematch.</span>
        <button type="button" onClick={socket.acceptRematch} className={BUTTON_SMALL_PRIMARY}>
          Accept
        </button>
        <button type="button" onClick={socket.declineRematch} className={BUTTON_SMALL}>
          Decline
        </button>
      </div>
    );
  }
  return (
    <>
      {declinedBy && declinedBy !== yourColor && (
        <p className="text-sm text-stone-400">Your opponent declined the rematch.</p>
      )}
      <button
        type="button"
        onClick={socket.offerRematch}
        disabled={socket.waitingFor.offerRematch}
        className="rounded-md bg-green-600 px-4 py-2 text-sm font-semibold text-white hover:bg-green-500 disabled:opacity-60"
      >
        ⟳ Rematch
      </button>
    </>
  );
}

function DrawControls({
  game,
  yourColor,
  socket,
}: {
  game: GameView;
  yourColor: Color;
  socket: Socket;
}) {
  if (game.drawOffer === yourColor) {
    return <p className="text-sm text-stone-400">You offered a draw. Waiting for an answer…</p>;
  }
  if (game.drawOffer !== null) {
    return (
      <div className="flex flex-wrap items-center gap-2 rounded-md bg-stone-800 px-3 py-2">
        <span className="text-sm">Your opponent offers a draw.</span>
        <button
          type="button"
          onClick={socket.acceptDraw}
          className="rounded-md bg-amber-500 px-3 py-1 text-sm font-semibold text-stone-900 hover:bg-amber-400"
        >
          Accept
        </button>
        <button
          type="button"
          onClick={socket.declineDraw}
          className="rounded-md border border-stone-600 px-3 py-1 text-sm hover:bg-stone-700"
        >
          Decline
        </button>
      </div>
    );
  }
  // The server refuses a draw before the first move (DRAW_TOO_EARLY); say so up front.
  const tooEarly = game.moves.length === 0;
  return (
    <button
      type="button"
      onClick={socket.offerDraw}
      disabled={tooEarly || socket.waitingFor.offerDraw}
      title={tooEarly ? 'A draw can be offered after the first move' : undefined}
      className="mr-2 rounded-md border border-stone-600 px-3 py-1 text-sm hover:bg-stone-800 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent"
    >
      Offer draw
    </button>
  );
}

/**
 * Plays a sound for each change from the server: a move, a capture, a check, the opponent
 * joining, the end. Nothing plays for the state the page opened with.
 */
function useGameSounds(game: GameView, yourColor: Color) {
  const opponent: Color = yourColor === 'white' ? 'black' : 'white';
  const current = {
    moves: game.moves.length,
    status: game.status,
    // The opponent offers a rematch: a short "attention" sound.
    opponentAsks: game.rematch.offeredBy === opponent,
  };
  const seen = useRef(current);
  useEffect(() => {
    const before = seen.current;
    seen.current = current;

    if (current.opponentAsks && !before.opponentAsks) {
      playSound('start');
    } else if (game.status === 'finished' && before.status !== 'finished') {
      const winner = game.result?.winner ?? null;
      playSound(winner === null ? 'draw' : winner === yourColor ? 'win' : 'lose');
    } else if (game.status === 'active' && before.status === 'waiting') {
      playSound('start');
    } else if (game.moves.length > before.moves) {
      const san = game.moves.at(-1)?.san ?? '';
      playSound(san.endsWith('+') ? 'check' : san.includes('x') ? 'capture' : 'move');
    }
  });
}

function SoundToggle() {
  const muted = useMuted();
  return (
    <button
      type="button"
      onClick={() => setMuted(!muted)}
      title={muted ? 'Turn sounds on' : 'Turn sounds off'}
      aria-pressed={!muted}
      className="rounded-md border border-stone-600 px-3 py-1 text-sm hover:bg-stone-800"
    >
      {muted ? '🔇 Sound off' : '🔊 Sound on'}
    </button>
  );
}

function ConnectionBadge({ status }: { status: 'connecting' | 'open' | 'reconnecting' }) {
  if (status === 'open') return null;
  return (
    <span className="rounded bg-amber-500/20 px-2 py-0.5 text-xs text-amber-300">
      {status === 'connecting' ? 'Connecting…' : 'Connection lost. Reconnecting…'}
    </span>
  );
}

function CopyLinkButton() {
  const [copied, setCopied] = useState(false);

  async function copy() {
    await navigator.clipboard.writeText(window.location.href);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <button
      type="button"
      onClick={() => void copy()}
      className="rounded-md border border-stone-600 px-3 py-1 text-sm hover:bg-stone-800"
    >
      {copied ? 'Link copied' : 'Copy link'}
    </button>
  );
}
