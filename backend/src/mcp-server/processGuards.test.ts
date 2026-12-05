import { EventEmitter } from 'node:events';
import { pino } from 'pino';
import { describe, expect, it, vi } from 'vitest';
import { installProcessGuards } from './processGuards.js';

describe('installProcessGuards', () => {
  it('shuts down cleanly on an uncaught exception or unhandled rejection (R08-01)', () => {
    const proc = new EventEmitter();
    const shutdown = vi.fn(() => Promise.resolve());
    installProcessGuards(pino({ level: 'silent' }), shutdown, proc as unknown as NodeJS.Process);
    proc.emit('uncaughtException', new Error('connection terminated'));
    proc.emit('unhandledRejection', new Error('boom'));
    expect(shutdown).toHaveBeenCalledWith('uncaughtException');
    expect(shutdown).toHaveBeenCalledWith('unhandledRejection');
  });
});
