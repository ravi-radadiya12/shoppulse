import { Router } from 'express';
import { knowledgeResponseSchema } from '@shoppulse/shared';
import type { Queryable } from '../db/index.js';
import * as knowledgeService from '../services/knowledgeService.js';

/** Read-only view of the indexed knowledge documents the chat and support assistants search. */
export function knowledgeRouter(db: Queryable): Router {
  const router = Router();
  // [FLOW 2.9] GET /api/knowledge (mounted in routes/index.ts behind requireAuth, so req.user is set): from
  // pages/Knowledge.tsx (FLOW 2.8) -> services/knowledgeService.ts:list (FLOW 2.10), response re-validated with the
  // shared Zod schema before it leaves the server -> JSON back to the page
  router.get('/', async (req, res, next) => {
    try {
      res.json(knowledgeResponseSchema.parse(await knowledgeService.list(db, req.user!)));
    } catch (err) {
      next(err);
    }
  });
  return router;
}
