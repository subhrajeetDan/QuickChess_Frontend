# QuickChess — frontend

The web app for QuickChess: React + TypeScript, built with Vite. It talks to the QuickChess
backend (`../QuickChess_Backend`) over HTTP and a WebSocket.

Design decisions and their reasons are in [DECISIONS.md](DECISIONS.md).

## Status

| #   | Step          | What it covers                                                        | Status  |
| --- | ------------- | --------------------------------------------------------------------- | ------- |
| F0  | Project setup | Vite + React + TS, Tailwind, router, dev proxy to the backend, types  | ✅ Done |
| F1  | Log in        | Login screen, sign-up form, play as guest, staying logged in          | ✅ Done |
| F2  | Lobby         | Create a game (color choice), join by ID or link                      | ✅ Done |
| F3  | Game page     | Board (react-chessboard), WebSocket hook, clocks, actions, moves list | ✅ Done |

## Screens

| Path            | Screen                                      | Who                          |
| --------------- | ------------------------------------------- | ---------------------------- |
| `/`             | Log in, link to sign-up, "Play as guest"    | not logged in (else → lobby) |
| `/signup`       | Sign-up form (username, email, password ×2) | not logged in (else → lobby) |
| `/lobby`        | Create or join a game                       | user or guest (else → `/`)   |
| `/game/:gameId` | The game                                    | user or guest (else → `/`)   |

Opening `/lobby` or a game link without being logged in shows the login screen first; after
logging in (or "Play as guest") you land on the page you opened.

## Running locally

Two terminals:

```sh
# 1. backend (port 3000)
cd ../QuickChess_Backend
npm run dev

# 2. frontend (port 5173)
npm install   # first time only
npm run dev
```

Open http://localhost:5173. Accounts you create are saved by the backend in its
`data/users.json`.

## How the frontend reaches the backend

The browser only talks to one address. Backend calls are forwarded:

| The page calls  | Forwarded to (development)     | Note                      |
| --------------- | ------------------------------ | ------------------------- |
| `/api/<path>`   | `http://localhost:3000/<path>` | `/api` is removed         |
| `/ws`           | `ws://localhost:3000/ws`       | WebSocket                 |
| everything else | the React app (`index.html`)   | so `/game/ABCD1234` works |

In development Vite does this (`server.proxy` in `vite.config.ts`). In production a reverse
proxy (nginx, Caddy) or the hosting platform's rewrite rules must do the same on one domain:

```
https://example.com/          → the built files in dist/ (unknown paths → index.html)
https://example.com/api/...   → backend, with /api removed
https://example.com/ws        → backend WebSocket (needs WebSocket upgrade support)
```

One origin means no CORS configuration is needed anywhere.

## Scripts

| Command             | What it does                               |
| ------------------- | ------------------------------------------ |
| `npm run dev`       | Dev server with hot reload on port 5173    |
| `npm run build`     | Type-check, then build to `dist/`          |
| `npm run preview`   | Serve the built `dist/` locally            |
| `npm run typecheck` | TypeScript only                            |
| `npm run lint`      | oxlint                                     |
| `npm run format`    | Prettier (write); `format:check` to verify |

## Folder map

```
src/
  main.tsx          entry: React root + router
  App.tsx           header and routes (see Screens)
  index.css         Tailwind
  api/types.ts      backend types, COPIED from the backend (keep in sync by hand)
  api/http.ts       api(): calls /api/..., turns backend errors into ApiError
  api/games.ts      createGame, joinGame, extractGameId (ID from a pasted link)
  session/          who is playing (user / guest / nobody): SessionProvider, useSession(),
                    RequireSession (sends visitors without a session to the login screen)
  components/       form building blocks (Field, buttons, AuthCard)
  game/             useGameSocket (live connection), GameBoard, clock and text helpers
  pages/            LoginPage, SignupPage, LobbyPage (+ RecentGames), GamePage, NotFoundPage
```
