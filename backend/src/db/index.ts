import { pool } from './pool.js';
import { readonlyPool } from './readonlyPool.js';

export { pool, query, withTransaction } from './pool.js';
export type { Queryable } from './pool.js';
export { readonlyPool } from './readonlyPool.js';

export async function closePools(): Promise<void> {
  await Promise.all([pool.end(), readonlyPool.end()]);
}
