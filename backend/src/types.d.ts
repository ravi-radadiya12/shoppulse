import type { UserContext } from '@shoppulse/shared';

declare global {
  namespace Express {
    interface Request {
      // `req.id` (request id) is already typed by pino-http; `requestId` middleware sets it.
      /** Set by `requireAuth`. */
      user?: UserContext;
      /** Set by `validate`. */
      validated?: { body?: unknown; query?: unknown; params?: unknown };
    }
  }
}

export {};
