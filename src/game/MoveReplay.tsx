/**
 * Under the board of a finished game: the move strip and the step buttons. Used by the
 * replay of a past game and by a finished live game after "View board".
 */
import { useEffect, useMemo, useRef } from 'react';
import type { PlayedMove } from '../api/types.ts';
import { describeMoves } from './moveText.ts';

export function MoveReplay(props: {
  moves: PlayedMove[];
  ply: number;
  lastPly: number;
  onSelect(ply: number): void;
}) {
  const { moves, ply, lastPly, onSelect } = props;
  return (
    <div className="space-y-2">
      <MoveStrip moves={moves} ply={ply} onSelect={onSelect} />
      <div className="flex items-center gap-2">
        <StepButton label="First position" onClick={() => onSelect(0)} disabled={ply === 0}>
          ⏮
        </StepButton>
        <StepButton label="Previous move" onClick={() => onSelect(ply - 1)} disabled={ply === 0}>
          ◀
        </StepButton>
        <StepButton label="Next move" onClick={() => onSelect(ply + 1)} disabled={ply === lastPly}>
          ▶
        </StepButton>
        <StepButton
          label="Last position"
          onClick={() => onSelect(lastPly)}
          disabled={ply === lastPly}
        >
          ⏭
        </StepButton>
        <span className="ml-2 text-sm text-stone-400" aria-live="polite">
          {ply === 0 ? 'Start' : `Move ${ply} of ${lastPly}`}
        </span>
      </div>
    </div>
  );
}

function StepButton(props: {
  label: string;
  onClick(): void;
  disabled: boolean;
  children: string;
}) {
  return (
    <button
      type="button"
      aria-label={props.label}
      title={props.label}
      onClick={props.onClick}
      disabled={props.disabled}
      className="rounded-md border border-stone-600 px-3 py-1 hover:bg-stone-800 disabled:opacity-40"
    >
      {props.children}
    </button>
  );
}

/**
 * The moves on one line in chess notation ("1. e4 e5 2. Nf3 …"), scrolling sideways. The
 * current move is highlighted and kept in the middle; any move can be clicked. Under it, the
 * current move in plain English ("White: Knight g1 to f3").
 */
function MoveStrip(props: { moves: PlayedMove[]; ply: number; onSelect(ply: number): void }) {
  const { moves, ply, onSelect } = props;
  const texts = useMemo(() => describeMoves(moves), [moves]);
  const stripRef = useRef<HTMLOListElement>(null);
  const currentRef = useRef<HTMLButtonElement>(null);

  // Keep the current move in the middle of the strip (at the start: scrolled to the left).
  useEffect(() => {
    const strip = stripRef.current;
    if (!strip) return;
    const current = currentRef.current;
    const left = current ? current.offsetLeft - strip.clientWidth / 2 + current.offsetWidth / 2 : 0;
    // jsdom (tests) has no element scrolling.
    if (typeof strip.scrollTo === 'function') strip.scrollTo({ left, behavior: 'smooth' });
  }, [ply]);

  const currentMove = ply > 0 ? moves[ply - 1] : undefined;

  return (
    <div className="space-y-1">
      <div className="relative">
        <ol
          ref={stripRef}
          aria-label="Moves"
          className="relative flex items-center gap-0.5 overflow-x-auto whitespace-nowrap rounded-md bg-stone-800 px-6 py-2 font-mono text-sm [scrollbar-width:none]"
        >
          {moves.map((move, i) => {
            const isCurrent = ply === i + 1;
            const number = Math.floor(i / 2) + 1;
            return (
              <li key={i} className="flex items-center">
                {move.color === 'white' && (
                  <span className={`${i === 0 ? '' : 'ml-2 '}mr-1 text-stone-500`}>{number}.</span>
                )}
                <button
                  ref={isCurrent ? currentRef : undefined}
                  type="button"
                  onClick={() => onSelect(i + 1)}
                  aria-current={isCurrent ? 'step' : undefined}
                  aria-label={`Move ${i + 1}: ${move.color === 'white' ? 'White' : 'Black'} ${move.san}`}
                  className={`rounded px-1.5 py-0.5 transition-colors ${
                    isCurrent
                      ? 'bg-amber-500 font-semibold text-stone-900'
                      : 'text-stone-300 hover:bg-stone-700 hover:text-stone-100'
                  }`}
                >
                  {move.san}
                </button>
              </li>
            );
          })}
        </ol>
        {/* Soft edges: more moves to scroll to on either side. */}
        <div className="pointer-events-none absolute inset-y-0 left-0 w-6 rounded-l-md bg-linear-to-r from-stone-800 to-transparent" />
        <div className="pointer-events-none absolute inset-y-0 right-0 w-6 rounded-r-md bg-linear-to-l from-stone-800 to-transparent" />
      </div>
      <p className="h-5 truncate text-sm text-stone-400" aria-live="polite">
        {currentMove &&
          `${currentMove.color === 'white' ? 'White' : 'Black'}: ${texts[ply - 1] ?? currentMove.san}`}
      </p>
    </div>
  );
}
