import { Router } from 'express';
import { knowledgeResponseSchema } from '@shoppulse/shared';
import type { Queryable } from '../db/index.js';
import * as knowledgeService from '../services/knowledgeService.js';

/** Read-only view of the indexed knowledge documents the chat and support assistants search. */
export function knowledgeRouter(db: Queryable): Router {
  const router = Router();
  router.get('/', async (req, res, next) => {
    try {
      res.json(knowledgeResponseSchema.parse(await knowledgeService.list(db, req.user!)));
    } catch (err) {
      next(err);
    }
  });
  return router;
}
