import { errorResponseSchema } from '@shoppulse/shared';
import type { z } from 'zod';
import { clearSession, getToken } from './session';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

type UnauthorizedHandler = () => void;
let onUnauthorized: UnauthorizedHandler = () => {
  window.location.assign('/login');
};

/** AuthProvider registers a handler so a 401 moves to /login without a page reload. */
export function setUnauthorizedHandler(handler: UnauthorizedHandler): void {
  onUnauthorized = handler;
}

/** For callers that use fetch directly (the chat stream): same 401 handling as apiFetch. */
export function handleUnauthorized(): void {
  clearSession();
  onUnauthorized();
}

export interface RequestOptions<T> {
  method?: 'GET' | 'POST';
  query?: Record<string, string | number | boolean | undefined>;
  body?: unknown;
  /** Validated against this schema in dev mode only (plan §13.5). */
  schema?: z.ZodType<T>;
  /** Login sets this: a 401 there is a wrong password, not an expired session. */
  skipAuthRedirect?: boolean;
  signal?: AbortSignal;
}

function buildUrl(path: string, query: RequestOptions<unknown>['query']): string {
  if (!query) return path;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== '') params.set(key, String(value));
  }
  const qs = params.toString();
  return qs ? `${path}?${qs}` : path;
}

async function toApiError(res: Response): Promise<ApiError> {
  try {
    const parsed = errorResponseSchema.safeParse(await res.json());
    if (parsed.success) {
      return new ApiError(res.status, parsed.data.error.code, parsed.data.error.message);
    }
  } catch {
    // body was not JSON: fall through to the generic error
  }
  return new ApiError(res.status, 'http_error', 'Something went wrong. Please try again.');
}

export async function apiFetch<T>(path: string, opts: RequestOptions<T> = {}): Promise<T> {
  // [FLOW 4.3] single gateway for all REST calls (login, dashboard, orders...); from useAuth.login (4.2) / Dashboard useQuery (4.9)
  const headers: Record<string, string> = { Accept: 'application/json' };
  const token = getToken();
  // [FLOW 4.3.1] attach the JWT from sessionStorage as a Bearer header; absent on login -> backend requireAuth reads it (FLOW 4.10)
  if (token) headers.Authorization = `Bearer ${token}`;
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';

  let res: Response;
  try {
    // [FLOW 4.3.2] buildUrl turns the query object into ?a=b (skips empty values); relative '/api/...' URL goes to the Vite proxy (FLOW 4.4)
    res = await fetch(buildUrl(path, opts.query), {
      method: opts.method ?? (opts.body !== undefined ? 'POST' : 'GET'),
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      signal: opts.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    throw new ApiError(0, 'network_error', 'Cannot reach the server. Check your connection.');
  }

  if (!res.ok) {
    // [FLOW 4.3.3] non-2xx: parse backend { error: { code, message } } (FLOW 4.13) into an ApiError for callers (e.g. Login.tsx 4.1.2)
    const error = await toApiError(res);
    if (res.status === 401 && !opts.skipAuthRedirect) {
      // [FLOW 4.14] expired/invalid token: wipe sessionStorage, then the registered handler nulls the user -> RequireAuth redirects to /login
      clearSession();
      onUnauthorized();
    }
    throw error;
  }

  const data: unknown = await res.json();
  // [FLOW 4.3.4] DEV-only check that the response matches the shared Zod schema (catches contract drift); prod trusts the cast -> returns to caller
  if (import.meta.env.DEV && opts.schema) {
    const parsed = opts.schema.safeParse(data);
    if (!parsed.success) {
      console.error(`Response from ${path} does not match the shared schema`, parsed.error);
      throw new ApiError(res.status, 'schema_mismatch', 'The server sent an unexpected response.');
    }
    return parsed.data;
  }
  return data as T;
}

/** Fetches a file with the Bearer token and returns it as a Blob (for report downloads). */
// [FLOW 3.6.1] apiDownload (from lib/downloadFile.ts): a plain fetch with the Bearer token in a header (never in the URL, since an <a href> couldn't send it) -> backend routes/reports.ts GET /:id/download (FLOW 3.6.2)
export async function apiDownload(path: string, signal?: AbortSignal): Promise<Blob> {
  const headers: Record<string, string> = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  let res: Response;
  try {
    res = await fetch(path, { headers, signal });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    throw new ApiError(0, 'network_error', 'Cannot reach the server. Check your connection.');
  }
  if (!res.ok) {
    const error = await toApiError(res);
    if (res.status === 401) {
      clearSession();
      onUnauthorized();
    }
    throw error;
  }
  // [FLOW 3.6.6] The PDF response body becomes a Blob -> back to lib/downloadFile.ts:downloadFile (FLOW 3.6.7); a 401 clears the session like any other call
  return res.blob();
}
