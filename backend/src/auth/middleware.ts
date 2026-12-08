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
      // [FLOW 4.10.1] pull the JWT out of "Authorization: Bearer <token>" (the header apiClient set in FLOW 4.3.1); missing/malformed -> AuthError 401
      const header = req.headers.authorization;
      const match = header ? /^Bearer\s+(\S+)$/i.exec(header) : null;
      if (!match?.[1]) throw new AuthError();
      // [FLOW 4.10.2] verify signature + expiry (auth/token.ts:verifyToken), then reload the user from the DB (auth/users.ts:findUserById) so a deleted user or changed role applies immediately
      const claims = verifyToken(match[1]);
      const user = await findUserById(db, claims.sub);
      if (!user)
        throw new AuthError('Your session is invalid or has expired. Please sign in again.');
      // [FLOW 4.10.3] req.user ({id, role, ...}) is what every handler passes to services as the UserContext -> next route handler (FLOW 4.12 / 4.11.2); failures -> errorHandler (FLOW 4.13)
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
