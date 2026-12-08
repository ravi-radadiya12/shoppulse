import pg from 'pg';
import { config } from '../config.js';
import { logger } from '../logger.js';

export type Queryable = Pick<pg.Pool | pg.PoolClient, 'query'>;

/** Pool for normal REST routes (role shoppulse_app, full CRUD). */
export const pool = new pg.Pool({ connectionString: config.DATABASE_URL });
pool.on('error', (err) => logger.error({ err }, 'app pool idle client error'));

// [FLOW 4.12.4b] thin helper every service uses: runs parameterized SQL on the shoppulse_app pool above and returns rows -> back to the service (e.g. salesService:periodTotals 4.12.4c, orderService:list 4.11.5)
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
  // Set when ROLLBACK fails: the client is released with the error so the pool discards it (R02-06).
  let brokenWith: Error | undefined;
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    // A failed ROLLBACK (broken connection) must not hide the original error.
    try {
      await client.query('ROLLBACK');
    } catch (rollbackErr) {
      brokenWith = rollbackErr instanceof Error ? rollbackErr : new Error('rollback failed');
    }
    throw err;
  } finally {
    client.release(brokenWith);
  }
}
