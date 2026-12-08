/**
 * An account's win/loss record at the top of Past games, over its saved games
 * (GET /me/stats). Only for logged-in users: guest games are not saved.
 * Nothing is shown with no games yet (the list below already says so).
 */
import { useEffect, useState } from 'react';
import { getMyStats } from '../api/games.ts';
import type { PlayerStats } from '../api/types.ts';

export function YourRecord({ token }: { token: string }) {
  const [record, setRecord] = useState<PlayerStats>();

  useEffect(() => {
    let cancelled = false;
    getMyStats(token).then(
      (result) => {
        if (!cancelled) setRecord(result);
      },
      () => {}, // a convenience: without it the page works the same
    );
    return () => {
      cancelled = true;
    };
  }, [token]);

  if (!record || record.played === 0) return null;

  return (
    <div className="flex flex-wrap gap-3" aria-label="Your record">
      <Stat label="Games" value={record.played} />
      <Stat label="Won" value={record.wins} className="text-green-400" />
      <Stat label="Lost" value={record.losses} className="text-red-400" />
      <Stat label="Drawn" value={record.draws} className="text-stone-300" />
    </div>
  );
}

function Stat({
  label,
  value,
  className = '',
}: {
  label: string;
  value: number;
  className?: string;
}) {
  return (
    <div className="min-w-20 rounded-lg border border-stone-700 bg-stone-950/40 px-4 py-2 text-center">
      <div className={`text-2xl font-semibold tabular-nums ${className}`}>{value}</div>
      <div className="text-xs uppercase tracking-wide text-stone-400">{label}</div>
    </div>
  );
}
