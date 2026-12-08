/**
 * A burst of confetti over the whole page for a few seconds (shown to the winner).
 * Drawn on a canvas that ignores the mouse; skipped if the user prefers reduced motion.
 */
import { useEffect, useRef } from 'react';

const COLORS = ['#f59e0b', '#fbbf24', '#22c55e', '#3b82f6', '#ef4444', '#a855f7', '#f5f5f4'];
const PIECES = 180;
const DURATION_MS = 4500;

interface Piece {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  angle: number;
  spin: number;
}

export function Confetti() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const width = (canvas.width = window.innerWidth);
    const height = (canvas.height = window.innerHeight);

    // Two cannons, bottom-left and bottom-right, shooting up and inwards.
    const pieces: Piece[] = Array.from({ length: PIECES }, (_, i) => {
      const fromLeft = i % 2 === 0;
      return {
        x: fromLeft ? 0 : width,
        y: height,
        vx: (fromLeft ? 1 : -1) * (4 + Math.random() * 9),
        vy: -(12 + Math.random() * 12),
        size: 6 + Math.random() * 6,
        color: COLORS[i % COLORS.length],
        angle: Math.random() * Math.PI,
        spin: (Math.random() - 0.5) * 0.4,
      };
    });

    const started = performance.now();
    let frame = 0;

    function draw(now: number) {
      const elapsed = now - started;
      ctx!.clearRect(0, 0, width, height);
      ctx!.globalAlpha =
        elapsed > DURATION_MS - 1000 ? Math.max(0, (DURATION_MS - elapsed) / 1000) : 1;
      for (const p of pieces) {
        p.vy += 0.35; // gravity
        p.vx *= 0.99; // air
        p.x += p.vx;
        p.y += p.vy;
        p.angle += p.spin;
        ctx!.save();
        ctx!.translate(p.x, p.y);
        ctx!.rotate(p.angle);
        ctx!.fillStyle = p.color;
        ctx!.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
        ctx!.restore();
      }
      if (elapsed < DURATION_MS) frame = requestAnimationFrame(draw);
      else ctx!.clearRect(0, 0, width, height);
    }
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-50 h-full w-full"
    />
  );
}
