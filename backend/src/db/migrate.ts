import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runner } from 'node-pg-migrate';
import { config } from '../config.js';
import { logger } from '../logger.js';

const migrationsDir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'migrations');

async function main(): Promise<void> {
  const direction = process.argv[2] === 'down' ? 'down' : 'up';
  const applied = await runner({
    databaseUrl: config.DATABASE_URL_OWNER,
    dir: migrationsDir,
    direction,
    count: direction === 'down' ? 1 : Infinity,
    migrationsTable: 'pgmigrations',
    log: (msg) => logger.debug(msg),
  });
  logger.info({ direction, count: applied.length }, 'migrations finished');
}

main().catch((err: unknown) => {
  logger.error({ err }, 'migration failed');
  process.exit(1);
});
