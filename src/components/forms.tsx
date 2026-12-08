/** Small building blocks shared by the login and sign-up forms. */
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from 'react';

interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  /** Message shown under the input (from the server's validation errors). */
  error?: string;
}

export function Field({ label, error, id, ...input }: FieldProps) {
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-sm font-medium text-stone-300">
        {label}
      </label>
      <input
        id={id}
        {...input}
        aria-invalid={error ? true : undefined}
        className={`w-full rounded-md border bg-stone-800 px-3 py-2 text-stone-100 outline-none focus:ring-2 focus:ring-amber-500 ${
          error ? 'border-red-500' : 'border-stone-600'
        }`}
      />
      {error && <p className="text-sm text-red-400">{error}</p>}
    </div>
  );
}

/** An error about the whole form (wrong password, server down, ...). */
export function FormError({ children }: { children: ReactNode }) {
  if (!children) return null;
  return (
    <p role="alert" className="rounded-md bg-red-950 px-3 py-2 text-sm text-red-300">
      {children}
    </p>
  );
}

export function PrimaryButton({ children, busy, ...button }: ButtonProps) {
  return (
    <button
      {...button}
      disabled={busy || button.disabled}
      className="w-full rounded-md bg-amber-500 px-4 py-2 font-semibold text-stone-900 hover:bg-amber-400 disabled:opacity-60"
    >
      {children}
    </button>
  );
}

export function SecondaryButton({ children, busy, ...button }: ButtonProps) {
  return (
    <button
      {...button}
      disabled={busy || button.disabled}
      className="w-full rounded-md border border-stone-500 px-4 py-2 font-semibold text-stone-100 hover:bg-stone-800 disabled:opacity-60"
    >
      {children}
    </button>
  );
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  busy?: boolean;
}

/** The centered card the login and sign-up forms sit in. */
/** Shown above the login / sign-up form when the visitor opened a shared game link. */
export function InviteNote({ gameId, children }: { gameId: string; children: ReactNode }) {
  return (
    <p className="rounded-md border border-amber-700/60 bg-amber-950/40 px-3 py-2 text-sm text-amber-200">
      You've been invited to game <span className="font-mono">{gameId}</span>. {children}
    </p>
  );
}

export function AuthCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mx-auto mt-10 max-w-sm space-y-6 rounded-xl border border-stone-700 bg-stone-950/40 p-6">
      <h1 className="text-center text-2xl font-semibold">{title}</h1>
      {children}
    </section>
  );
}
