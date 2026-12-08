/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

/** Where the QuickChess backend runs during development. */
const BACKEND = 'http://localhost:3000';

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    // The browser only ever talks to this dev server (one origin, so no CORS).
    // Vite forwards backend calls to the backend:
    //   /api/games/abc  →  http://localhost:3000/games/abc   (the /api prefix is removed)
    //   /ws             →  ws://localhost:3000/ws           (WebSocket)
    // In production a reverse proxy or the hosting platform does the same.
    proxy: {
      '/api': {
        target: BACKEND,
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
      '/ws': {
        target: BACKEND,
        ws: true,
      },
    },
  },
  // Tests (npm test): Vitest + React Testing Library in a simulated browser (jsdom).
  // No backend is needed: tests replace fetch and WebSocket with fakes.
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
  },
});
