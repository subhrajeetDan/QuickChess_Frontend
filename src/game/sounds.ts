/**
 * Game sounds, made in the browser with the Web Audio API (no sound files to download).
 *
 * Browsers only allow audio after the user has interacted with the page (click, key press). The
 * audio context is created on first use and resumed on the first click/key, so a page opened
 * straight from a link stays silent until the player touches it.
 *
 * Mute setting: localStorage "quickchess.muted" ("1" = muted), shared by every tab.
 */
import { useSyncExternalStore } from 'react';

export type SoundKind = 'move' | 'capture' | 'check' | 'start' | 'win' | 'lose' | 'draw';

const MUTED_KEY = 'quickchess.muted';

let context: AudioContext | undefined;

function audio(): AudioContext | undefined {
  if (typeof AudioContext === 'undefined') return undefined;
  context ??= new AudioContext();
  if (context.state === 'suspended') void context.resume().catch(() => {});
  return context;
}

// Unlock audio on the first interaction with the page.
if (typeof window !== 'undefined') {
  const unlock = () => {
    audio();
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
  };
  window.addEventListener('pointerdown', unlock);
  window.addEventListener('keydown', unlock);
}

/** One note: frequency (Hz), start offset and length (s), waveform, loudness (0–1). */
interface Note {
  freq: number;
  at: number;
  length: number;
  type?: OscillatorType;
  volume?: number;
}

function playNotes(notes: Note[]) {
  const ctx = audio();
  if (!ctx || ctx.state !== 'running') return;
  const start = ctx.currentTime + 0.01;
  for (const note of notes) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = note.type ?? 'sine';
    osc.frequency.value = note.freq;
    const t = start + note.at;
    const peak = note.volume ?? 0.25;
    // Short attack, exponential fade: a soft "pluck" instead of a click.
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(peak, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + note.length);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + note.length + 0.02);
  }
}

/** A short noise burst (the "knock" of a capture). */
function playKnock(volume: number) {
  const ctx = audio();
  if (!ctx || ctx.state !== 'running') return;
  const length = 0.09;
  const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * length), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) {
    data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 3;
  }
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 1400;
  const gain = ctx.createGain();
  gain.gain.value = volume;
  source.connect(filter).connect(gain).connect(ctx.destination);
  source.start();
}

const C5 = 523.25;
const E5 = 659.25;
const G5 = 783.99;
const C6 = 1046.5;

export function playSound(kind: SoundKind) {
  if (isMuted()) return;
  switch (kind) {
    case 'move':
      playNotes([{ freq: 220, at: 0, length: 0.08, type: 'triangle', volume: 0.35 }]);
      return;
    case 'capture':
      playKnock(0.6);
      playNotes([{ freq: 160, at: 0, length: 0.1, type: 'triangle', volume: 0.35 }]);
      return;
    case 'check':
      playNotes([
        { freq: 880, at: 0, length: 0.12, type: 'square', volume: 0.08 },
        { freq: 1175, at: 0.12, length: 0.18, type: 'square', volume: 0.08 },
      ]);
      return;
    case 'start':
      playNotes([
        { freq: C5, at: 0, length: 0.15 },
        { freq: G5, at: 0.12, length: 0.25 },
      ]);
      return;
    case 'win':
      playNotes([
        { freq: C5, at: 0, length: 0.18 },
        { freq: E5, at: 0.14, length: 0.18 },
        { freq: G5, at: 0.28, length: 0.18 },
        { freq: C6, at: 0.42, length: 0.5 },
      ]);
      return;
    case 'lose':
      playNotes([
        { freq: 392, at: 0, length: 0.25, type: 'triangle' },
        { freq: 349.23, at: 0.22, length: 0.25, type: 'triangle' },
        { freq: 293.66, at: 0.44, length: 0.6, type: 'triangle' },
      ]);
      return;
    case 'draw':
      playNotes([
        { freq: 440, at: 0, length: 0.25, type: 'triangle' },
        { freq: 440, at: 0.25, length: 0.4, type: 'triangle' },
      ]);
      return;
  }
}

// ── Mute setting ─────────────────────────────────────────────────────────────

const listeners = new Set<() => void>();

export function isMuted(): boolean {
  return localStorage.getItem(MUTED_KEY) === '1';
}

export function setMuted(muted: boolean) {
  if (muted) localStorage.setItem(MUTED_KEY, '1');
  else localStorage.removeItem(MUTED_KEY);
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === MUTED_KEY) listener();
  };
  window.addEventListener('storage', onStorage); // another tab changed it
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

/** The mute setting as React state (updates in every component and tab). */
export function useMuted(): boolean {
  return useSyncExternalStore(subscribe, isMuted);
}
