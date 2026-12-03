import pg from 'pg';
import { config } from '../config.js';
import { logger } from '../logger.js';

/** Pool used ONLY by the agent's tools (role chat_readonly: SELECT allow-list, read-only, 5s timeout). */
export const readonlyPool = new pg.Pool({ connectionString: config.DATABASE_URL_READONLY });
readonlyPool.on('error', (err) => logger.error({ err }, 'readonly pool idle client error'));
