# QuickChess frontend — decisions log

Every design decision that is not obvious from the code: what was chosen, what else was
considered, and why. Newest step at the bottom. The backend has its own log in
`../QuickChess_Backend/DECISIONS.md`.

Format per entry: **Decision** — why. _Alternatives:_ what was not chosen and why not.

---

## Process

- Same as the backend: options with pros and cons first; build; type-check, lint and a live run
  on localhost; the user's approval; then tests (Vitest + React Testing Library). No git yet.
- **Own decisions log** (this file) instead of a section in the backend's: the frontend is a
  separate project and will likely be a separate repository.

## Step F0 — Project setup

- **Separate sibling folder `QuickChess/QuickChess_Frontend`.** Builds and deploys on its own;
  can become its own git repository. _Alternative:_ inside the backend folder as one repo — easier
  type sharing, but mixes tooling, docs and future git setup.
- **React + TypeScript + Vite.** Largest ecosystem, most chess board components, simple fast
  tooling. _Alternatives:_ Svelte (fewer chess components), Vue (no advantage here), Next.js
  (server rendering and its own server, not needed for a game page), plain JS (painful with
  several screens, state and reconnects).
- **Board: `react-chessboard`** (MIT): drag-and-drop and click-to-move, highlighting, flipping.
  _Alternatives:_ `chessground`, the lichess board — the best one, but **GPL-3.0**, which would
  require releasing the frontend under the GPL; our own board — lots of work (drag, touch,
  animation).
- **chess.js in the browser for move hints only** (dots on legal squares, knowing when to ask for
  a promotion piece). The server is still the only judge: the page shows a move only after the
  server's `game_state`. _Alternative:_ no hints, as on the test page — simpler, worse to play.
- **Dev proxy, one origin.** The page calls `/api/...` and `/ws`; Vite forwards them to
  `localhost:3000` and removes the `/api` prefix. No CORS setup in any environment.
  _Alternative:_ call `localhost:3000` directly + `CORS_ORIGINS` on the backend — CORS settings
  in every environment.
- **`/api` prefix on the frontend side only.** Keeps page routes (`/game/:id`) and backend routes
  (`/games/:id`) clearly apart; the proxy removes it, so the backend is unchanged. If the backend
  later serves the frontend itself, it would mount its router under `/api` (one line).
- **Production (not set up yet):** a reverse proxy or the hosting platform's rewrites on one
  domain: `/` → built files (unknown paths → `index.html`), `/api/*` → backend without `/api`,
  `/ws` → backend WebSocket. Alternative to decide later: the backend serves `dist/` itself (one
  process, but frontend and backend deploy together).
- **Types copied into `src/api/types.ts`**, kept in sync by hand. Dates are strings there (JSON).
  _Alternative:_ a shared package with npm workspaces — no copies, more setup than this size
  needs.
- **Two screens with React Router** (`/` lobby, `/game/:gameId` game) and **React's own state**
  plus one WebSocket hook (coming in F2). No Redux or similar: one game at a time doesn't need it.
- **Tailwind CSS** (v4, via its Vite plugin) for styling.
- **Kept from the Vite template:** oxlint (the template's linter; fast, enough for now) and
  TypeScript settings. Added Prettier with the backend's settings so both projects look the same.

## Step F1 — Log in, sign up, play as guest

- **The first screen is the login screen** (`/`), with a link to sign-up (`/signup`) and a
  "Play as guest" button. Logged-in users and guests skip it and go to the lobby.
- **Pages that need a player** (`/lobby`, `/game/:id`) send visitors without a session to the
  login screen and remember the page; after logging in or "Play as guest" they land on it. So a
  shared game link opened while logged in goes straight to the game as that account; opened
  while logged out it shows the login screen first. (Narrowed in F6: only game links are
  remembered; everything else lands in the lobby.)
- **Where tokens are kept:**
  - user login token → `localStorage`: stays logged in after closing the browser, shared by
    every tab (two tabs = the same user).
  - guest token → `sessionStorage`: one guest per tab, so two tabs can play each other (as on
    the test page); gone when the tab closes.
  - Logging in removes the tab's guest token. "Log out" / "Leave" removes both.
    _Alternative:_ an `httpOnly` cookie (page scripts can't read it, safer against XSS) — needs
    cookie and CSRF handling on the backend; see open items.
- **A saved token is checked with the server when the page opens** (`/auth/me` or
  `/guests/me`; one `GET /me` since F18). Rejected (401) → deleted; server unreachable → kept for the next try. A
  "Loading…" state covers the check, so the login screen doesn't flash for logged-in users.
- **Validation is the server's job.** The forms show the server's messages next to the fields
  (`VALIDATION_ERROR` details, `USERNAME_TAKEN`, `EMAIL_TAKEN`). The browser only checks that
  the two passwords match (the server never sees the second one).
- **One login field for username or email**, matching the backend's `{ login, password }`.
- **Session state lives in one React context** (`session/`): `useSession()` gives the current
  session and `login`, `signup`, `playAsGuest`, `logout`.
- **Checked by hand in Chrome:** sign-up (too-short password shows the server's message),
  lobby greeting, reload keeps the login, log out, wrong password message, log in by email,
  play as guest. Approved by the user; tests still to write.

## Step F2 — Lobby

- **Two cards: "New game" and "Join a game".** New game: White / Random / Black (default
  Random), then Create → `/game/<ID>`. Join: type the ID **or paste the whole link**; the ID is
  taken out of the link.
- **Join is checked in the lobby** (`POST /games/:id/join`) before going to the game page, so
  "no such game" / "game full" show where the ID was typed. The game page calls join again
  when it opens; that is harmless (join is idempotent) and makes shared links work the same
  way for both players.
- **An ID with the wrong shape is refused in the browser** (8 characters from the backend's
  alphabet), saving a request; whether the game exists is still the server's answer.
- **A rejected token (401) logs out**, and the login screen brings you back afterwards.
- **The game page is a first version** until F3: it shows the ID, a "Copy link" button, your
  color, both players (guest or user) and the status, with a "Check again" button while
  waiting. (Replaced in F3.)
- **Your recent games** (added after F3, the user's suggestion): a list under the two cards, one
  row per game (opponent, your color, result or "waiting"/"in progress"). A row opens the game:
  live if it's still going, the final position if it's over. Hidden when empty.
- **Logging out forgets the current page** (bug fix after F3). Before, logging out on a game
  page remembered that page, so the next login, or a new guest, was sent back to the old game
  (a new guest even got "game already has two players"). Now Log out / Leave goes to the login
  screen with nothing remembered, and the next login lands in the lobby. Coming back to a page
  after login is only for opening a link while logged out, or a token rejected mid-game.

## Step F3 — Board and live game

- **Two steps on the game page:** first `POST /games/:id/join` over HTTP (seats you; shows "no
  such game" / "game full"), then the WebSocket for everything live. The HTTP answer is shown
  at once, so the board appears without waiting for the socket.
- **One WebSocket connection per tab** (`game/useGameSocket.ts`): auth → `enter_game` → every
  `game_state` replaces the shown state. Reconnects after 1 s, 2 s, 4 s … 10 s; close code 4401
  logs out. Each tab has its own connection; the server groups them by game id into a room.
- **Board: react-chessboard v5**, drag or click-then-click. chess.js in the browser gives the
  dots on legal squares and knows when to ask for a promotion piece (own chooser: v5 has none).
  Board flipped for Black; last move highlighted.
- **A move is shown immediately, before the server confirms it** (changed from "only after the
  server's answer"). After a drag the board already shows the piece moved, so waiting would make
  it jump back and forth. The server's next `game_state` replaces it; if the server refuses the
  move, the position goes back and the reason is shown. The server still decides.
- **Clocks count down in the browser** from the server's last snapshot, redrawn every 100 ms;
  under 10 s they show tenths; the running clock turns red under 30 s. Same for the 60-second
  first-move countdown.
- **Resign asks "Yes, resign / No" on the page**, not with a browser `confirm()` dialog.
- **Errors from the server** (not your turn, game over, …) are shown until the next game state.
- **Check and game over are shown clearly** (added after the user's feedback that a checkmate
  only appeared as a line of text):
  - Check: the checked king's square glows red (found with chess.js from the shown position, so
    it also stays on after checkmate), and the status line turns red: "Check! …". The status line
    reads the check from the server's last move (`+` at the end of its SAN).
  - Game over: a panel over the board with the reason ("Checkmate", "Out of time", …), the
    headline (You won / You lost / Draw) and the full sentence; "View board" closes it to see the
    final position, "New game" goes to the lobby. It also shows when opening a finished game from
    "Your recent games".
  - _Alternative:_ a browser `alert()` — blocks the page and looks out of place.
  - The side panel no longer repeats the result and "New game" while the panel is open (the
    user's feedback); after "View board" it shows "Show result" and "New game".
- **Sounds, generated with the Web Audio API** (`game/sounds.ts`): move, capture, check, opponent
  joined, win, loss, draw. No sound files, no package. Played when a new state arrives from the
  server, not for the state the page opened with. Browsers only allow audio after a click or key
  press on the page, so audio starts on the first one. A "Sound on/off" button on the game page,
  saved in `localStorage` (all tabs). _Alternatives:_ recorded sound files — nicer, but need
  files with a suitable license; a sound library (howler.js) — not needed for a few short tones.
- **Confetti for the winner** (`components/Confetti.tsx`): a canvas over the page for ~4.5 s,
  ignores the mouse, skipped when the system asks for reduced motion. Only when the game ends
  while the page is open, not when opening an old finished game. _Alternative:_ the
  `canvas-confetti` package — less code of our own, one more dependency for a ~70-line effect.
- **Moves in plain English** (`game/moveText.ts`): "Knight g1 to f3", "Queen h5 takes pawn on f7,
  checkmate", "Castles kingside (short)", "…, becomes a queen", "(en passant)". The game is
  replayed with chess.js to know which piece moved and what it took; the chess notation (SAN) is
  still shown small on the right. One line per move, the list scrolls to the newest.
- **Undo (takeback)**, rules on the backend (Step 11): after your move, an "↶ Undo move (4 s) · 3
  left" button counts down for 5 s; the opponent then sees "wants to undo their last move:
  Accept / Decline" with a short sound. While waiting, the asker sees "Waiting for your
  opponent…".
- **Rematch**: a green "⟳ Rematch" button in the result panel (and in the side panel after "View
  board"). The opponent sees Accept / Decline; on accept the server creates the new game and
  **both screens move to it by themselves** (the finished game's state carries its id). An old
  game opened later shows "Go to the rematch" instead of jumping.
- **WebSocket logs in the browser console** — **temporary, for debugging and testing in
  development only; to be removed later** (see Open items) (`game/wsLog.ts`, the user asked): `[ws] → move`
  (sent, amber), `[ws] ← game_state` (received, green, the full message to expand), open /
  closed with code / reconnecting. On in `npm run dev`; in a production build only after
  `localStorage.setItem('quickchess.wsLog', '1')`. The token in `auth` is printed as
  `[hidden]`.
- **Undo moved under the board** (the user's request), next to your own clock, where you look
  right after moving; the opponent's Accept / Decline appears there too.
- **Absent players** (backend Step 13; replaces a first "no move for 3 minutes" warning the
  same day):
  - While it's your turn, any click, key, scroll or mouse movement on the page sends
    `still_here` (at most every 30 s), so a player who is at the page is never asked anything.
  - After 2 minutes without any: under the board, "⚠ Are you still there? Answer within 42 s or
    you lose. [I'm here]" with a sound. The opponent sees "Checking if Black is still there…".
  - Opponent disconnected: "Black disconnected. They lose in 42 s unless they reconnect." (with
    a sound). Your own connection lost: "Connection lost. Reconnecting… If you're not back within
    1 minute, you lose."
  - The opening-move text says "or you lose"; it only exists for White's opening move.
- **Each game id gets a fresh page** (the route component is keyed by the id), so moving to the
  rematch starts clean: new connection, clocks, sounds, result panel.

- **Types synced with the database step** (backend Step 15): each move has `clockMsLeft` (the
  mover's clock right after it) and a game has `rematchOf`. Not shown on screen yet (move times
  could be shown in the move list later).

- **Your record in the lobby** (backend Step 16), for logged-in users only: four boxes —
  Games, Won, Lost, Drawn — over the saved games ("no finished games yet" at zero). Hidden for
  guests (they have no saved games) and if the request fails.
- ~~Saved games that can't be opened~~: replaced in Step F5 (Past games page and replay).

## Step F4 — Tests (after approval)

Written once the user confirmed everything works on localhost. 86 tests; `npm test`
(`npm run test:watch` while working).

- **Vitest + React Testing Library + jsdom** (a simulated browser in Node). Vitest uses the
  same Vite config, so no second build setup. _Alternative:_ Jest — needs its own TypeScript/ESM
  setup (as on the backend); Playwright — a real browser, slower; worth adding later for a few
  end-to-end checks against the real backend.
- **No backend in tests**: `fetch` and `WebSocket` are replaced with fakes
  (`src/test/helpers.tsx`); the test plays the server's part (sends `game_state`, errors,
  closes the connection) and checks what the page shows and sends. Never touches a running
  server. _Alternative:_ mock our own modules (`useGameSocket`, `api`) — simpler, but then the
  hook and the API wrapper wouldn't be tested.
- **Tests render the whole app at an address** (`renderApp('/game/AbCd2345')`) with the real
  session and routes, so redirects (login → back to the game link) are tested as users see them.
- **Test files sit next to the code** (`LoginPage.test.tsx` beside `LoginPage.tsx`), the usual
  Vitest layout; type-checked with the app, not included in the build.
- The temporary WebSocket logs are silenced in tests (mocked in `src/test/setup.ts`).
- Covered: result / status texts, moves in English, clock helpers, the API wrapper, game-ID
  parsing; F1 login / sign-up / guest / saved token / redirects; F2 create, join, recent games;
  F3+ the game page (connect, moves, check, errors, resign, draw, game over, rematch, undo,
  activity check, disconnects, rejected token).
- **Two bugs found by the tests, fixed:**
  - Countdowns could show 1 s too much for up to 0.1 s after a new state (the page's "now" is
    refreshed every 100 ms and could be older than the arrival time). Elapsed time is now never
    negative.
  - Activity (`still_here`) was not reported during the first 30 s after opening or reloading
    the page: the "at most every 30 s" limit counted from page load instead of from "never
    sent". A player reloading late in their turn could have lost despite being active.
- **A flaky test helper, fixed later:** the game-page tests looked for the WebSocket as soon as
  the page heading appeared, but React may open it (in an effect) a moment later; under load
  some tests failed with "No WebSocket was opened". The helper now waits for the socket itself
  (6 full runs clean).

## Step F5 — Past games page and replay (backend Step 17)

The user decided: finished games leave the lobby and get their own page with filters and
pages; the server keeps a finished game only for the rematch window.

- **Lobby: "Your current games"** (waiting / in progress only) replaces "Your recent games".
  Accounts also see the record boxes and a **Past games →** link (also in the header).
- **Past games (`/past-games`)**: filter All / Won / Lost / Drawn (result only for now; time
  controls later), 20 per page, newest first, page navigation at the end of the list
  (← Previous · 1 … 4 5 6 … 12 · Next →) with "Showing 21–40 of 57".
  - The filter and page are in the address (`?result=win&page=2`), so Back, reload and
    bookmarks keep them. _Alternative:_ component state only — simpler, but Back after opening
    a replay would return to page 1 / All.
  - A new filter starts at page 1. "All" and page 1 are left out of the address.
  - Guests see "Past games are kept for accounts only".
- **Replay (`/past-games/:id`)**: read-only board (same board component, moving turned off),
  both players with their clocks, the result, and the move list.
  - Step through with ⏮ ◀ ▶ ⏭, the arrow keys (← → Home End), or by clicking a move. Opens on
    the final position.
  - The positions are computed in the browser from the saved moves with chess.js (the server
    stores moves, not positions). Clocks at each step = each side's time after its last move
    so far; the final position shows the clocks when the game ended.
  - A game against a guest has no saved moves: final position only, with a note.
- **Rematch window**: when the server says `rematch.closed`, the Rematch button becomes
  "Rematch is no longer available". Opening a game link that is no longer live: for an
  account, if the game is in its past games, the page goes to the replay instead of an error.
  The "not found" message now explains the 2-minute window.

## Step F6 — Where login and sign-up land; game invites

- **Log in, sign up, "Play as guest" → the lobby**, with one exception: a shared game link
  (`/game/:id`) opened while logged out. Then the visitor lands in that game afterwards.
  - Before, any protected page was remembered (e.g. a Past games replay), so a login could
    land on an old replay instead of the lobby. `useReturnTo()` now honours only `/game/:id`.
  - _Alternative:_ remember every page (the usual "return to where you were"). Rejected: the
    user wants a fresh login to start in the lobby; only an invite should skip it.
- **Invite note**: when the remembered page is a game link, the login screen says "You've been
  invited to game X" with the three choices (log in, sign up, play as guest). The sign-up form
  shows the same note and a "Play as guest instead" button, so a first-time visitor can
  change their mind without going back.
- **Replay note fix**: a game with 0 moves (e.g. a draw agreed before the first move) said
  "Moves are saved only for games between two accounts", which was wrong for two accounts.
  It now says "No moves were played in this game."; the accounts note shows only when moves
  were played but not saved.
- **"Offer draw" is disabled until the first move** (tooltip says why), matching the
  backend's new `DRAW_TOO_EARLY` rule (backend Step 18). If the server refuses anyway, its
  message is shown as-is.
- **No Resign button while answering the opponent's draw offer**: only "Your opponent offers
  a draw" with Accept / Decline. Once it's answered (or a move ends it, see backend Step 18)
  "Offer draw" and "Resign" come back. While waiting on your OWN offer, Resign stays.
  - _Why:_ one decision at a time; resigning by mistake while meaning to decline a draw is
    the worst possible misclick.
- **The win/loss record moved from the lobby to the top of Past games** (user's choice). The
  lobby is only for creating/joining games and your current games; stats sit next to the
  games they count. With 0 games it shows nothing (the list already says "No finished games
  yet."). _Alternatives:_ remove it entirely, or keep it in the lobby.
- **Removed the "Past games →" link next to the record in the lobby**: the header already
  has "Past games" on every page, so it was a duplicate. The record stays in the lobby.

## Step F19 — `abandoned` removed (backend Step 33)

- No old data to support: the `abandoned` end reason (the old 3-minute inactivity rule) is
  gone from `GameEndReason` in `api/types.ts`, from `resultReason` ("stopped responding") and
  from its test. The backend no longer has it either.

## Step F18 — One "who am I" call: `GET /me` (backend Step 28)

- The backend replaced `GET /auth/me` and `GET /guests/me` with one `GET /me` for both kinds
  of token. It answers `{ kind: 'user', user }` or `{ kind: 'guest', guest }`: the same shape
  as the app's `Session`, so `restoreSession` just adds the token. New type `Me` in
  `api/types.ts`.
- `restoreSession` is now one helper, `check(storage, key)`, used twice (login token first,
  then the tab's guest token) instead of two copies of the same try/catch. Same behaviour:
  401 → the token is deleted; server unreachable → kept.
- Test stubs answer `/me` instead of the old URLs.

## Step F17 — New API URLs for your own games (backend Step 26)

- The backend moved the logged-in player's lists under `/me`: `/games/mine` → `/me/games`,
  `/games/mine/record` → `/me/stats`, `/games/history` → `/me/past-games`,
  `/games/history/:id` → `/me/past-games/:id`. `src/api/games.ts` calls the new URLs; the
  comments in `src/api/types.ts` and `YourRecord.tsx` and the test stubs match. The app's
  own page addresses (e.g. `/history`) are unchanged.
- Both projects changed together: the old URLs no longer exist on the server.
- **Names matched to the backend (its Step 27):** `listMyGames` → `listMyCurrentGames`,
  `getMyRecord` → `getMyStats`, type `PlayerRecord` → `PlayerStats`. The "Your record"
  heading and the `YourRecord` component are unchanged: "record" is the chess word players
  see on screen.

## Step F16 — Plain, short result messages (nothing said twice)

- **Problem (user):** the game-over panel said the reason three times. It had the title "NO
  FIRST MOVE WITHIN 60 SECONDS", then "You won", then "You won: White did not play the
  opening move within 60 seconds." The wording was also too technical.
- **Now** one short sentence of _why_ (`resultReason`), which never repeats who won:
  - the player who caused the ending is "You" or their color: "White didn't make a move.",
    "You resigned.", "Black ran out of time.", "White left the game.";
  - "Checkmate." and plain draw reasons: "Both players agreed.", "Stalemate: no legal moves
    left.", "Not enough pieces left to checkmate.", "The same position came up three
    times.", "50 moves without a capture or a pawn move.".
- **Where:**
  - game-over panel: headline ("You won" / "You lost" / "Draw") + the reason; the small
    uppercase reason title is removed;
  - status line beside the board: both in one line, "You won. White didn't make a move.";
  - past game's result box: headline + reason (title removed);
  - Past games list: the reason only (the Win/Loss/Draw badge already says the outcome).
- Removed: `reasonTitle`, `resultText` (replaced by `resultReason`).
- **No "Rematch is no longer available." message** (user's request): when the rematch window
  closes, the Rematch button just disappears from the panel and the side panel.
- Tests: gameText unit tests rewritten; page tests check that the panel says each thing once
  and that "didn't make a move" replaces the 60-second rule text. 129 tests.

## Step F15 — The New game form on a finished game's page

- **Decision (user's choice):** after a live game ends and the player clicks "View board",
  the lobby's **New game form** appears under the match result: choose White / Random / Black,
  then Create game. This saves the trip to the lobby.
- It replaces the side panel's "New game" link (which went to the lobby). Rematch stays,
  just above the form.
- The result panel over the board keeps its own "New game" link to the lobby (unchanged).
- Not on a past game's replay.
- The form is shared with the lobby (`components/CreateGameForm.tsx`), so both work the same:
  same color choice, same errors, and a rejected token logs out.
- _Tried first and reverted (misread request):_ a one-click "New game" with a random color.
- Tests: the form shows only after View board; choosing Black and creating sends `{ color:
'black' }` and opens the new game. 130 tests.

## Step F14 — Live game: no move list; after the end, the same replay as Past games

- **Decision (user's request):**
  - **during a game:** no move list (just the board);
  - **after the end, "View board":** the move strip and the step buttons appear under the
    board, exactly as in a past game's replay (the board, the highlighted last move and both
    clocks follow the step; the ← → Home End keys work);
  - **"Show result" removed:** the result stays in the status line beside the board, with
    Rematch and New game.
- The replay code is shared:
  - `game/replay.ts`: positions, clocks at a step, `useReplay` with the keys;
  - `game/MoveReplay.tsx`: the strip and the step buttons.
- The keys are active only after "View board". During a game they do nothing, so they
  can't change the board by accident.
- Also removed: the leftover "a move was taken back" sound (undo is gone, F11).
- Tests: no move list during a game; after View board the strip, steps and plain-English line;
  no Show result. The replay key test now waits until the key listener is attached (it failed
  once when the machine was busy). 129 tests.

## Step F13 — Replay: a move strip instead of the move list

- **Decision (user's request):** the replay's move list beside the board looked unprofessional.
  It is replaced by one **move strip** under the board.
- **The strip:**
  - one line in standard notation with move numbers (`1. e4 e5 2. Nf3 …`), scrolling sideways;
  - the current move is highlighted and kept in the middle; the strip scrolls smoothly as you
    step;
  - any move can be clicked;
  - soft fading edges show that there is more to scroll to.
- Under it, one line describes the current move in plain English ("White: Knight g1 to f3"),
  so the readable text from F5 is kept without the long list.
- The step buttons, arrow keys and the "Move N of M" counter are unchanged.
- _Alternatives:_
  - a two-column notation table (like most chess sites): still a tall panel beside the board;
  - notation only, no plain English: less clear for casual players.
- The live game page still has its own move list (not part of this request).
- Tests: the strip's text and move numbers, clicking a move, the plain-English line following
  the current move. 128 tests.

## Step F12 — Header navigation: Back button, Lobby link; page "Back to…" links removed

- **Decision (user's request):** one place to navigate, in the header. Removed the "Back to the
  lobby" / "Back to Past games" links from the game page (error), Past games, the replay
  (and its error), and Not found.
- **Back button (←), left of QuickChess:** goes to the previous page in this tab
  (`navigate(-1)`). If the page was opened straight from a link, there is no previous page
  (`location.key === 'default'`), so it goes to the lobby instead of leaving the site. It is
  shown when logged in, everywhere except the lobby itself (the home page).
- **QuickChess → the lobby** when logged in (it went to `/`, which redirected there anyway);
  logged out it still goes to the login screen.
- **"Lobby" link** next to "Past games", for users and guests.
- On a game nobody has joined yet, Back is caught by the existing leave guard (F8), like the
  browser's back button.
- _Alternative:_ Back always goes to the lobby. Rejected: that would just repeat the Lobby
  link, and from a replay you would expect Back to return to Past games.
- Tests: new `Header.test.tsx` (links, Back to the previous page, Back with no previous page →
  lobby, none in the lobby, none when logged out); the 3 tests that looked for the old links
  were updated. 127 tests.

## Step F11 — Undo (takeback) removed

- **Decision (user's call):** undo added more complexity than value; removed in both projects
  (backend Step 22).
- **Removed:**
  - the "Undo move (N s) · N left" button and the "You asked to undo…" / "Your opponent wants
    to undo…" Accept / Decline row under the board;
  - `takebackMsLeft` in `game/clock.ts`;
  - the socket actions `requestTakeback` / `acceptTakeback` / `declineTakeback`;
  - `takeback` / `takebackMsLeft` / `TakebackState` and the three messages in `api/types.ts`;
  - the takeback fields in the test `sampleGame`.
- The "attention" sound now plays only for a rematch offer from the opponent.
- The one-click guard (F10) now covers Offer draw and Rematch only.
- Tests: the undo tests (4 page tests, 1 countdown test, 1 double-click test) removed.
  122 tests.

## Step F10 — Undo, Offer draw and Rematch: one request per click

- **Problem:** a double click sent two requests. The server refused the second one (e.g.
  "You already asked to take back this move", `TAKEBACK_NOT_ALLOWED`), and the page showed
  that error even though the first request had worked.
- **Choice:** from the click until the server's next reply, the button is disabled and further
  clicks send nothing (`useOneShotActions` in `GamePage.tsx`). A "reply" is any new game state
  or any error newer than the click (so "not connected" also makes it usable again).
- The "waiting" state is derived from timestamps (click time vs `receivedAt` / `error.at`),
  with no timers or effects.
- **The server checks stay** as the real safeguard (two tabs, a slow network, a modified page).
- _Alternatives:_
  - only hide the error message when it is caused by a double click: the duplicate request
    is still sent, and the decision of which errors to hide gets fragile;
  - a fixed delay (e.g. 1 s) on the button: too short on a slow network, and annoying on a
    fast one.
- Resign and the Accept / Decline buttons are not included. Resign already asks to confirm,
  and Accept / Decline disappear as soon as the reply arrives.
- Tests: a double click on each of the three buttons sends one message; an error or a new
  state makes the button usable again. 128 tests.

## Step F9 — Switching tab or app during a game = away (activity check removed)

- **Removed "Are you still there?"**: the warning, the "I'm here" button, the automatic
  activity reports (`useReportActivity`, `still_here`) and `inactivityMsLeft` (backend Step
  21). An idle player just runs down their own clock.
- **Hidden page during an active game → the connection is closed on purpose**
  (`useGameSocket`, `visibilitychange`): switching tabs, minimising the browser, or on a
  phone moving to another app or the home screen. The server then counts the player as away:
  the opponent sees "White left the game. They lose in 60 s unless they come back.", and
  after 1 minute the game ends (`disconnected`). While hidden it does not retry.
- **Visible again → reconnects at once** (auth, enter_game, full state), which clears the
  countdown if within the minute.
- **Only while the game is active.** Not while waiting (the creator often switches app to
  send the link) and not after the end (the rematch window closes when a player leaves).
- Wording (user's choice):
  - while the opponent is away: "White disconnected. Waiting for them to reconnect… (45 s)".
  - the result: "You won: Black left the game." (title "Left the game"). The "did not come
    back within 1 minute" part was dropped: the countdown already said so.
- The rematch window is now 1 minute (backend Step 21); the "no live game" message says so.
- _Known limit:_ a second tab of the same player that stays visible keeps them "present"
  (the rule is about the player having the game open somewhere).
- Tests: hidden → closed and no retries; visible → reconnects with auth + enter_game; not
  while waiting or after the game. 123 tests.

## Step F8 — Leaving a game nobody has joined

- **While your game waits for an opponent, leaving asks first**: "Leave and cancel this game?
  Nobody has joined yet. If you leave now, the game is cancelled and the link you shared will
  stop working." Buttons: "Stay and wait" / "Cancel game and leave".
  - Covers the browser's Back button and every link out of the page (logo, header links).
  - "Cancel game and leave" → `DELETE /games/:id` (backend Step 20), then the navigation goes
    on. If the opponent joined at that moment (409 `GAME_NOT_WAITING`) the page stays and the
    game goes on; if the game is already gone, it just leaves; a network error is shown in
    the dialog.
  - The question disappears by itself if the opponent joins while it is open.
  - **Log out** is not held up: logging out ends the page at once (the game is left to the
    server's 30-minute clean-up).
- **Router change: `<BrowserRouter>` → `createBrowserRouter` + `<RouterProvider>`** (main.tsx;
  tests: `createMemoryRouter`). Blocking navigation (`useBlocker`) only works with this
  "data router". All routes stay in App's `<Routes>` under one `*` route, so nothing else
  changed. _Alternative:_ catch Back by hand (`popstate` + an extra history entry). Rejected:
  fragile, and links inside the app would need separate handling.
- **Closing the tab or reloading can't show this dialog**: browsers only allow their own
  generic "Leave site?" prompt, and a reload must not cancel the game. Not added: such a game
  is removed after 30 minutes if nobody joins.
- Tests (GamePage.test): Back asks, Stay, Cancel and leave (DELETE sent with the token, then
  the lobby), the logo asks too, 409 → stays, network error shown, Log out not blocked, no
  question once the opponent joined. 122 tests.

- **The check warning is only for the player in check.** Before, the player who gave check
  also saw a red "Check! Black to move." Now: in check → red "Check! Your king is attacked.
  Your move."; the one who gave check → the normal "Black to move." (`youAreInCheck` in
  gameText.ts). The check sound still plays for both (it marks the move itself).

- **Clearer wording for the two "absent player" endings** (they are different rules):
  - `abandoned` (still connected, no move or activity for 3 minutes, no answer to "Are you
    still there?") → title "Stopped responding", "You won: White stopped responding (inactive
    for 3 minutes)." Before: 'did not respond to "Are you still there?"' — it described the
    mechanism, not what happened.
  - `disconnected` (connection closed, not back within 1 minute) → "You won: Black
    disconnected and did not come back within 1 minute."
  - _Rejected:_ calling both "disconnected": an inactive player's connection was open, so it
    would be wrong (e.g. a tab left in the background).

## Step F7 — Tests for F5 and F6 (after approval)

Same approach as F4: the whole app rendered at an address, a fake backend (fetch) and a fake
WebSocket; tests check what the user sees and what is sent.

- **`src/pages/PastGames.test.tsx`** (new):
  - the list: one row per game (outcome, opponent, result sentence, moves) linking to the
    replay; "Showing X–Y of N"; no page buttons when it fits on one page.
  - filters: ask the server for that result from page 1; the chosen one is marked.
  - pages: first, last and the pages around the current one; Next/Previous; the request
    follows the page. Empty list, empty filter, a page past the end, a server error.
  - a guest: the "accounts only" note, nothing requested.
  - the replay: opens on the final position (result, players, final clocks); step buttons,
    ← → Home End, clicking a move; the clocks follow the moves; a game against a guest and a
    0-move game show the right note; someone else's game → "not in your past games".
  - The step position is checked through the "Move N of M" label and the highlighted move,
    not through the board's internal markup (that belongs to react-chessboard).
- **`GamePage.test.tsx`**: "Offer draw" disabled before the first move; the closed rematch
  ("Rematch is no longer available.", no Rematch button); a dead game link that is one of
  your saved games opens the replay without a WebSocket.
- **`LoginPage.test.tsx`**: the invite note (and its absence without one); "Play as guest"
  from a game link → that game; any other page → lobby after login; from a game link the
  sign-up form keeps the invite and leads to the game; "Play as guest instead" there.
- **`LobbyPage.test.tsx`**: Past games is linked only from the header.
- 111 tests (25 new).

---

## Open items

- **Remove the WebSocket event logs later** (debugging/testing in development only):
  delete `src/game/wsLog.ts` and its `logSent` / `logReceived` / `logEvent` calls and the
  `error` listener's log in `src/game/useGameSocket.ts`, and the `vi.mock('../game/wsLog.ts')`
  line in `src/test/setup.ts`. Backend: see its DECISIONS.md.

- Types are copied from the backend; a change there must be copied here by hand.
- Production routing (reverse proxy vs. backend serving `dist/`) not decided yet.
- Login token in `localStorage` can be read by any script on the page (XSS risk). Consider an
  `httpOnly` cookie before going live.
- One account = one player: to test both sides alone, use a logged-in user in one browser and
  a guest in a private window (or two guests in two tabs).
