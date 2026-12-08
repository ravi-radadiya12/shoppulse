import { createApp } from './app.js';
import { config } from './config.js';
import { closePools, pool } from './db/index.js';
import { logger } from './logger.js';
import { startReportCleanup } from './reports/cleanup.js';
import { closeBrowser } from './reports/generatePdf.js';

// [FLOW 4.5] process entry: builds the Express app (middleware chain in app.ts:createApp) and listens on config.PORT (3001); receives requests proxied in FLOW 4.4
const server = createApp().listen(config.PORT, () => {
  logger.info({ port: config.PORT }, 'ShopPulse API listening');
});

// [FLOW 3.7.3a] boot: start the hourly expired-report cleanup (uses the owner pool, it deletes rows) -> reports/cleanup.ts:startReportCleanup
const stopCleanup = startReportCleanup(pool, logger);

function shutdown(signal: string): void {
  logger.info({ signal }, 'shutting down');
  stopCleanup();
  server.close(() => {
    // [FLOW 3.7.5a] shutdown: close the shared Chromium before the DB pools -> reports/generatePdf.ts:closeBrowser
    closeBrowser()
      .then(() => closePools())
      .catch((err: unknown) => logger.error({ err }, 'error closing pools'))
      .finally(() => process.exit(0));
  });
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
