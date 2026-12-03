import pg from 'pg';
import { config } from '../config.js';
import { logger } from '../logger.js';

export type Queryable = Pick<pg.Pool | pg.PoolClient, 'query'>;

/** Pool for normal REST routes (role shoppulse_app, full CRUD). */
export const pool = new pg.Pool({ connectionString: config.DATABASE_URL });
pool.on('error', (err) => logger.error({ err }, 'app pool idle client error'));

export async function query<T extends pg.QueryResultRow>(
  db: Queryable,
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  const result = await db.query<T>(text, params);
  return result.rows;
}

export async function withTransaction<T>(
  fn: (client: pg.PoolClient) => Promise<T>,
  target: pg.Pool = pool,
): Promise<T> {
  const client = await target.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
