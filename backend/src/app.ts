import express from 'express';
import { pool } from './db/index.js';
import { logger } from './logger.js';

export type PingDb = () => Promise<void>;

const pingAppPool: PingDb = async () => {
  await pool.query('SELECT 1');
};

export function createApp(pingDb: PingDb = pingAppPool): express.Express {
  const app = express();
  app.use(express.json());
  app.get('/api/health', async (_req, res) => {
    try {
      await pingDb();
      res.json({ status: 'ok', db: 'ok' });
    } catch (err) {
      logger.error({ err }, 'health check: database unreachable');
      res.status(503).json({ status: 'degraded', db: 'down' });
    }
  });
  return app;
}
