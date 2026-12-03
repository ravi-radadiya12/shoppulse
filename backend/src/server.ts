import { createApp } from './app.js';
import { config } from './config.js';
import { closePools, pool } from './db/index.js';
import { logger } from './logger.js';
import { startReportCleanup } from './reports/cleanup.js';
import { closeBrowser } from './reports/generatePdf.js';

const server = createApp().listen(config.PORT, () => {
  logger.info({ port: config.PORT }, 'ShopPulse API listening');
});

const stopCleanup = startReportCleanup(pool, logger);

function shutdown(signal: string): void {
  logger.info({ signal }, 'shutting down');
  stopCleanup();
  server.close(() => {
    closeBrowser()
      .then(() => closePools())
      .catch((err: unknown) => logger.error({ err }, 'error closing pools'))
      .finally(() => process.exit(0));
  });
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
