/**
 * Calls to the backend's HTTP API. Every path goes through the /api proxy (see vite.config.ts).
 *
 * A failed request throws ApiError with the backend's error code and message, and for
 * validation errors the per-field problems.
 */
import type { ErrorBody } from './types.ts';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  /** For VALIDATION_ERROR: field name → message, e.g. { password: 'Password must be ...' }. */
  readonly fieldErrors: Record<string, string>;

  constructor(status: number, code: string, message: string, fieldErrors = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.fieldErrors = fieldErrors;
  }
}

interface FieldIssue {
  path: string;
  message: string;
}

export async function api<T>(
  method: 'GET' | 'POST' | 'DELETE',
  path: string,
  options: { body?: unknown; token?: string } = {},
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: {
        ...(options.body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(options.token ? { authorization: `Bearer ${options.token}` } : {}),
      },
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', 'Cannot reach the server. Is it running?');
  }

  const json: unknown = await res.json().catch(() => undefined);
  if (res.ok) return json as T;

  const error = (json as ErrorBody | undefined)?.error;
  if (!error) {
    // e.g. the proxy's own 502/504 when the backend is down
    throw new ApiError(res.status, 'NETWORK_ERROR', 'Cannot reach the server. Is it running?');
  }

  const fieldErrors: Record<string, string> = {};
  if (error.code === 'VALIDATION_ERROR' && Array.isArray(error.details)) {
    for (const issue of error.details as FieldIssue[]) {
      fieldErrors[issue.path] ??= issue.message; // first problem per field
    }
  }
  throw new ApiError(res.status, error.code, error.message, fieldErrors);
}
