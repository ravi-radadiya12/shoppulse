import type { RequestHandler } from 'express';
import type { z } from 'zod';
import { summarizeZodError } from './errorHandler.js';
import { ValidationError } from '../errors.js';

export interface ValidationSchemas {
  body?: z.ZodType;
  query?: z.ZodType;
  params?: z.ZodType;
}

/**
 * Parses body, query and params with the given Zod schemas. Parsed values go on `req.validated`
 * (Express 5 makes `req.query` read-only, so it is never overwritten).
 */
export function validate(schemas: ValidationSchemas): RequestHandler {
  return (req, _res, next) => {
    const validated: NonNullable<typeof req.validated> = {};
    for (const key of ['params', 'query', 'body'] as const) {
      const schema = schemas[key];
      if (!schema) continue;
      const result = schema.safeParse(req[key]);
      if (!result.success) {
        next(new ValidationError(summarizeZodError(result.error)));
        return;
      }
      validated[key] = result.data;
    }
    req.validated = validated;
    next();
  };
}

/** Typed accessor for a validated part; throws if `validate` did not run for it. */
export function validated<T>(
  req: { validated?: { body?: unknown; query?: unknown; params?: unknown } },
  key: 'body' | 'query' | 'params',
): T {
  const value = req.validated?.[key];
  if (value === undefined) throw new Error(`validate() did not run for ${key}`);
  return value as T;
}
