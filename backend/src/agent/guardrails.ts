import { ZodError } from 'zod';
import type { Role, UserContext } from '@shoppulse/shared';
import { LIMITS } from '../config/limits.js';
import { AppError, ForbiddenError } from '../errors.js';

export class ToolTimeoutError extends Error {
  constructor(ms: number) {
    super(`The tool took longer than ${Math.round(ms / 1000)} seconds and was stopped.`);
    this.name = 'ToolTimeoutError';
  }
}

/** Unknown tool names and aborted requests surface to the model as plain tool errors. */
export class ToolError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ToolError';
  }
}

// [FLOW 1.8.3] Guardrail used by loop.ts runTool and the MCP server (FLOW 5.4): each tool lists
// [FLOW 1.8.3]   its allowed roles; a mismatch throws ForbiddenError, which becomes a tool_result
// [FLOW 1.8.3]   error the model explains. Other guardrails in this file: withTimeout (a slow tool
// [FLOW 1.8.3]   cannot hang the turn), raceAbort (Stop button cancels), safeMessage (no stack traces).
/** Throws a ForbiddenError when the user's role may not call the tool. */
export function assertAllowed(tool: { name: string; roles: readonly Role[] }, user: UserContext) {
  if (!tool.roles.includes(user.role)) {
    throw new ForbiddenError(
      `Access denied: the ${tool.name} tool is not available for your role.`,
    );
  }
}

/** Rejects with ToolTimeoutError after `ms`; clears its timer either way. */
export async function withTimeout<T>(
  work: Promise<T>,
  ms: number = LIMITS.toolTimeoutMs,
): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new ToolTimeoutError(ms)), ms);
  });
  try {
    return await Promise.race([work, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/** Resolves with the work, or rejects as soon as the signal aborts. */
export async function raceAbort<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) throw new ToolError('The request was cancelled.');
  let onAbort: (() => void) | undefined;
  const aborted = new Promise<never>((_, reject) => {
    onAbort = () => reject(new ToolError('The request was cancelled.'));
    signal.addEventListener('abort', onAbort, { once: true });
  });
  try {
    return await Promise.race([work, aborted]);
  } finally {
    if (onAbort) signal.removeEventListener('abort', onAbort);
  }
}

/** "from: Invalid date; limit: Too big" style summary of a Zod failure. */
export function summarizeZodError(err: ZodError): string {
  const parts = err.issues.map((issue) => {
    const field = issue.path.join('.') || 'input';
    return `${field}: ${issue.message}`;
  });
  return `Invalid arguments. ${parts.join('; ')}`;
}

/**
 * The text of an error that is safe to hand to the model. Known error types keep their message;
 * anything else becomes a generic sentence so stack traces, SQL and paths never reach the model.
 */
/** Coarse failure category that is safe to show in the trace panel. */
export function errorCategory(err: unknown): string {
  if (err instanceof ZodError) return 'invalid_arguments';
  if (err instanceof ToolTimeoutError) return 'timeout';
  if (err instanceof ToolError) return 'tool_error';
  if (err instanceof AppError) return 'not_allowed_or_failed';
  return 'unexpected';
}

export function safeMessage(err: unknown): string {
  if (err instanceof ZodError) return summarizeZodError(err);
  if (err instanceof AppError || err instanceof ToolTimeoutError || err instanceof ToolError) {
    return err.message;
  }
  return 'The tool failed unexpectedly. Try again, or answer without it.';
}

export interface CappedRows<T> {
  rows: T[];
  truncated: boolean;
  total_count: number;
}

/** Caps the rows sent to the model (plan §9.5) and reports the real total. */
export function capRows<T>(rows: T[], max: number = LIMITS.maxRowsToModel): CappedRows<T> {
  return { rows: rows.slice(0, max), truncated: rows.length > max, total_count: rows.length };
}
