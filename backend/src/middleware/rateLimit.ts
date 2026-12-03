import { rateLimit } from 'express-rate-limit';
import type { RequestHandler } from 'express';
import { RateLimitError } from '../errors.js';

/** Per-IP fixed-window limiter that fails with the standard error shape. */
export function ipRateLimit(limit: number, message?: string): RequestHandler {
  return rateLimit({
    windowMs: 60_000,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (_req, _res, next) => next(new RateLimitError(message)),
  });
}
