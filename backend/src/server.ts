import { createApp } from './app.js';
import { config } from './config.js';
import { closePools } from './db/index.js';
import { logger } from './logger.js';

const server = createApp().listen(config.PORT, () => {
  logger.info({ port: config.PORT }, 'ShopPulse API listening');
});

function shutdown(signal: string): void {
  logger.info({ signal }, 'shutting down');
  server.close(() => {
    closePools()
      .catch((err: unknown) => logger.error({ err }, 'error closing pools'))
      .finally(() => process.exit(0));
  });
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
