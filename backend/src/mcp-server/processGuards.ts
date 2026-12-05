import type { Logger } from 'pino';

type Proc = Pick<NodeJS.Process, 'on'>;

/**
 * Last-resort handlers: log the failure and run the normal shutdown instead of dying with a stack
 * trace, so the MCP client sees a clean close (R08-01).
 */
export function installProcessGuards(
  log: Logger,
  shutdown: (reason: string) => Promise<void>,
  proc: Proc = process,
): void {
  proc.on('uncaughtException', (err: unknown) => {
    log.error({ err }, 'uncaught exception');
    void shutdown('uncaughtException');
  });
  proc.on('unhandledRejection', (reason: unknown) => {
    log.error({ err: reason }, 'unhandled rejection');
    void shutdown('unhandledRejection');
  });
}
