import { Router } from 'express';
import { reportIdParamSchema, reportsResponseSchema } from '@shoppulse/shared';
import type { Queryable } from '../db/index.js';
import { validate, validated } from '../middleware/validate.js';
import * as reportService from '../services/reportService.js';

/** Reports of the signed-in user (plan §8.2). Generation happens through the chat tool. */
export function reportsRouter(db: Queryable, dir?: string): Router {
  const router = Router();

  router.get('/', async (req, res, next) => {
    try {
      const items = await reportService.list(db, req.user!);
      res.json(reportsResponseSchema.parse({ items }));
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id/download', validate({ params: reportIdParamSchema }), async (req, res, next) => {
    try {
      const { id } = validated<{ id: string }>(req, 'params');
      const file = await reportService.getFile(db, req.user!, { id, ...(dir ? { dir } : {}) });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
      res.setHeader('Cache-Control', 'private, no-store');
      res.send(file.data);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
