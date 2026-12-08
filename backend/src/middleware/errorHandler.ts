import type { ErrorRequestHandler, RequestHandler } from 'express';
import type { ErrorResponse } from '@shoppulse/shared';
import { z } from 'zod';
import { AppError, NotFoundError } from '../errors.js';

/** Summarises Zod issues as "field: rule" pairs, without echoing the rejected values. */
export function summarizeZodError(err: z.ZodError): string {
  const parts = err.issues.slice(0, 5).map((issue) => {
    const field = issue.path.length > 0 ? issue.path.join('.') : 'input';
    return `${field}: ${issue.message}`;
  });
  return `Invalid request. ${parts.join('; ')}`;
}

function body(code: string, message: string): ErrorResponse {
  return { error: { code, message } };
}

export const notFoundHandler: RequestHandler = (_req, _res, next) => {
  next(new NotFoundError('Route not found.'));
};

/** The single place errors become HTTP responses. Stacks are logged here and never sent. */
export const errorHandler: ErrorRequestHandler = (err: unknown, req, res, next) => {
  if (res.headersSent) {
    next(err);
    return;
  }
  // [FLOW 4.13.2] every next(err) lands here (mounted last in app.ts 4.5.5); known AppError -> { error: { code, message } } with its status, the shape shared/src/api/common.ts errorResponseSchema describes
  // -> browser apiClient.toApiError (FLOW 4.3.3); a 401 here triggers the redirect path (FLOW 4.14)
  if (err instanceof AppError) {
    res.status(err.status).json(body(err.code, err.message));
    return;
  }
  if (err instanceof z.ZodError) {
    res.status(400).json(body('validation_error', summarizeZodError(err)));
    return;
  }
  // body-parser errors carry a 4xx status and a safe `type` (too large, bad JSON).
  if (typeof err === 'object' && err !== null && 'type' in err && 'status' in err) {
    const { type, status } = err;
    if (type === 'entity.too.large' && status === 413) {
      res.status(413).json(body('payload_too_large', 'Request body is too large.'));
      return;
    }
    if (type === 'entity.parse.failed') {
      res.status(400).json(body('validation_error', 'Request body is not valid JSON.'));
      return;
    }
    // Other client errors from body-parser (415 charset or encoding, aborted request) are not faults.
    if (typeof status === 'number' && status >= 400 && status < 500) {
      res.status(status).json(body('bad_request', 'The request could not be processed.'));
      return;
    }
  }
  // [FLOW 4.13.3] anything unexpected: stack goes to the server log only, the client gets a generic 500 (no stack traces leave the server)
  req.log.error({ err }, 'unhandled error');
  res.status(500).json(body('internal_error', 'Something went wrong on our side.'));
};
