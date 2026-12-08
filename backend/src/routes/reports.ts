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
      // [FLOW 3.7.1] GET /api/reports (from pages/Reports.tsx useQuery, behind requireAuth): the caller's own unexpired reports -> services/reportService.ts:list (FLOW 3.7.2); response validated against shared reportsResponseSchema
      const items = await reportService.list(db, req.user!);
      res.json(reportsResponseSchema.parse({ items }));
    } catch (err) {
      next(err);
    }
  });

  // [FLOW 3.6.2] GET /api/reports/:id/download (from lib/apiClient.ts:apiDownload): requireAuth reads the Bearer header, validate() checks the id is a UUID (shared reportIdParamSchema) -> getFile
  router.get('/:id/download', validate({ params: reportIdParamSchema }), async (req, res, next) => {
    try {
      // [FLOW 3.6.3] Owner + expiry enforced inside the service using req.user -> services/reportService.ts:getFile (FLOW 3.6.4)
      const { id } = validated<{ id: string }>(req, 'params');
      const file = await reportService.getFile(db, req.user!, { id, ...(dir ? { dir } : {}) });
      // [FLOW 3.6.5] Send the bytes as an attachment, private/no-store; the browser side turns them into a Blob -> frontend lib/apiClient.ts:apiDownload (FLOW 3.6.6)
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
