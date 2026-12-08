import { Link, Route, Routes, useLocation, useNavigate } from 'react-router';
import GamePage from './pages/GamePage.tsx';
import LobbyPage from './pages/LobbyPage.tsx';
import LoginPage from './pages/LoginPage.tsx';
import NotFoundPage from './pages/NotFoundPage.tsx';
import PastGamePage from './pages/PastGamePage.tsx';
import PastGamesPage from './pages/PastGamesPage.tsx';
import SignupPage from './pages/SignupPage.tsx';
import { RequireSession } from './session/RequireSession.tsx';
import { displayName, useSession } from './session/session.ts';

/**
 * Screens:
 *   /              log in, link to sign-up, "Play as guest"   (logged in → /lobby)
 *   /signup        sign-up form                               (logged in → /lobby)
 *   /lobby         create or join a game                      (needs a user or guest)
 *   /game/:gameId  the game                                   (needs a user or guest)
 *   /past-games    your finished games, filter + pages        (accounts; guests see a note)
 *   /past-games/:gameId  replay of one finished game          (accounts)
 */
export default function App() {
  return (
    <div className="min-h-screen bg-stone-900 text-stone-100">
      <Header />
      <main className="mx-auto max-w-5xl p-6">
        <Routes>
          <Route path="/" element={<LoginPage />} />
          <Route path="/signup" element={<SignupPage />} />
          <Route
            path="/lobby"
            element={
              <RequireSession>
                <LobbyPage />
              </RequireSession>
            }
          />
          <Route
            path="/game/:gameId"
            element={
              <RequireSession>
                <GamePage />
              </RequireSession>
            }
          />
          <Route
            path="/past-games"
            element={
              <RequireSession>
                <PastGamesPage />
              </RequireSession>
            }
          />
          <Route
            path="/past-games/:gameId"
            element={
              <RequireSession>
                <PastGamePage />
              </RequireSession>
            }
          />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </main>
    </div>
  );
}

function Header() {
  const { session, logout } = useSession();
  const navigate = useNavigate();
  const location = useLocation();
  const name = displayName(session);

  // Logging out on purpose starts fresh: go to the login screen WITHOUT remembering the current
  // page, so the next login lands in the lobby (not back in an old game).
  function onLogout() {
    logout();
    navigate('/', { replace: true });
  }

  // The lobby is the home page. Logged out, "/" shows the login screen instead.
  const home = name ? '/lobby' : '/';
  const showBack = Boolean(name) && location.pathname !== '/lobby';

  // Back = the previous page in this app. Opened straight from a link (nothing before it in
  // this tab's history), there is no previous page, so it goes home.
  function onBack() {
    if (location.key === 'default') navigate(home);
    else navigate(-1);
  }

  return (
    <header className="flex items-center justify-between border-b border-stone-700 px-6 py-3">
      <div className="flex items-center gap-3">
        {showBack && (
          <button
            type="button"
            onClick={onBack}
            aria-label="Back"
            title="Back"
            className="rounded-md px-2 py-1 text-lg leading-none text-stone-300 hover:bg-stone-800 hover:text-amber-300"
          >
            ←
          </button>
        )}
        <Link to={home} className="text-xl font-bold tracking-tight">
          QuickChess
        </Link>
      </div>
      {name && (
        <div className="flex items-center gap-4 text-sm">
          <Link to="/lobby" className="text-stone-300 hover:text-amber-300">
            Lobby
          </Link>
          {session.kind === 'user' && (
            <Link to="/past-games" className="text-stone-300 hover:text-amber-300">
              Past games
            </Link>
          )}
          <span>
            {name}
            {session.kind === 'guest' && <span className="text-stone-400"> (guest)</span>}
          </span>
          <button
            type="button"
            onClick={onLogout}
            className="rounded-md border border-stone-600 px-3 py-1 hover:bg-stone-800"
          >
            {session.kind === 'guest' ? 'Leave' : 'Log out'}
          </button>
        </div>
      )}
    </header>
  );
}
