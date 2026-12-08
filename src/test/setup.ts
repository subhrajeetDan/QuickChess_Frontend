/**
 * Runs before every test file (vite.config.ts → test.setupFiles).
 */
import '@testing-library/jest-dom/vitest'; // expect(...).toBeInTheDocument() and friends
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

// The temporary WebSocket console logs (wsLog.ts) would flood the test output.
vi.mock('../game/wsLog.ts', () => ({ logSent() {}, logReceived() {}, logEvent() {} }));

// jsdom has no canvas drawing; it prints "Not implemented" for every call. The confetti
// already handles "no canvas" (it draws nothing), so say so quietly.
HTMLCanvasElement.prototype.getContext = (() =>
  null) as typeof HTMLCanvasElement.prototype.getContext;

afterEach(() => {
  cleanup(); // unmount what the test rendered
  localStorage.clear();
  sessionStorage.clear();
  vi.unstubAllGlobals(); // fetch / WebSocket fakes
  vi.useRealTimers();
});
