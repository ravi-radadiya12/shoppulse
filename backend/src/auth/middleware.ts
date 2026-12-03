import type { RequestHandler } from 'express';
import type { Role } from '@shoppulse/shared';
import { pool, type Queryable } from '../db/index.js';
import { AuthError, ForbiddenError } from '../errors.js';
import { verifyToken } from './token.js';
import { findUserById } from './users.js';

/**
 * Reads `Authorization: Bearer <jwt>`, loads the user from the database (so a deleted user or a
 * changed role takes effect immediately) and sets `req.user`.
 */
export function requireAuth(db: Queryable = pool): RequestHandler {
  return async (req, _res, next) => {
    try {
      const header = req.headers.authorization;
      const match = header ? /^Bearer\s+(\S+)$/i.exec(header) : null;
      if (!match?.[1]) throw new AuthError();
      const claims = verifyToken(match[1]);
      const user = await findUserById(db, claims.sub);
      if (!user)
        throw new AuthError('Your session is invalid or has expired. Please sign in again.');
      req.user = user;
      next();
    } catch (err) {
      next(err);
    }
  };
}

/** Must run after `requireAuth`. */
export function requireRole(...roles: Role[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.user) {
      next(new AuthError());
      return;
    }
    if (!roles.includes(req.user.role)) {
      next(new ForbiddenError());
      return;
    }
    next();
  };
}
