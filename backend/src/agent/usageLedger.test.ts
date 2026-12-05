import { describe, expect, it } from 'vitest';
import { silentLog } from './testing.js';
import { UsageLedger } from './usageLedger.js';

const HOUR = 3_600_000;
// 2026-12-05 10:00 IST
const START = Date.parse('2026-12-05T04:30:00Z');

function make(overrides: ConstructorParameters<typeof UsageLedger>[0] = {}) {
  const clock = { now: START };
  const ledger = new UsageLedger({ now: () => clock.now, log: silentLog, ...overrides });
  return { ledger, clock };
}

describe('UsageLedger', () => {
  it('stops a user after the daily message limit and resets next IST day', () => {
    const { ledger, clock } = make({ limits: { chatMessagesPerDayPerUser: 2 } });
    ledger.admit('u1');
    ledger.admit('u1');
    expect(() => ledger.admit('u1')).toThrowError(/daily limit/);
    ledger.admit('u2');
    clock.now += 24 * HOUR;
    ledger.admit('u1');
  });

  it('rolls the day at midnight IST, not UTC', () => {
    const { ledger, clock } = make({ limits: { chatMessagesPerDayPerUser: 1 } });
    clock.now = Date.parse('2026-12-05T18:00:00Z'); // 23:30 IST
    ledger.admit('u1');
    clock.now = Date.parse('2026-12-05T18:45:00Z'); // 00:15 IST next day
    ledger.admit('u1');
  });

  it('stops a user over the daily cost cap', () => {
    const { ledger } = make({ limits: { chatCostUsdPerDayPerUser: 0.1 } });
    ledger.admit('u1');
    ledger.recordCost('u1', 0.11);
    expect(() => ledger.admit('u1')).toThrowError(/daily limit/);
    ledger.admit('u2');
  });

  it('stops everyone over the global budget and warns once near it', () => {
    const warnings: unknown[] = [];
    const log = { ...silentLog, warn: (...a: unknown[]) => warnings.push(a) } as never;
    const { ledger } = make({
      log,
      limits: { chatCostUsdPerDayGlobal: 1, globalBudgetAlertShare: 0.5 },
    });
    ledger.admit('u1');
    ledger.recordCost('u1', 0.6);
    ledger.recordCost('u1', 0.1);
    expect(warnings).toHaveLength(1);
    ledger.recordCost('u2', 0.4);
    try {
      ledger.admit('u3');
      expect.unreachable();
    } catch (err) {
      expect(err).toMatchObject({ code: 'quota_exceeded', status: 429 });
    }
  });

  it('honours the kill switch', () => {
    let on = true;
    const { ledger } = make({ enabled: () => on });
    ledger.admit('u1');
    on = false;
    try {
      ledger.admit('u1');
      expect.unreachable();
    } catch (err) {
      expect(err).toMatchObject({ code: 'chat_disabled', status: 503 });
    }
  });

  it('puts repeat offenders on a cooldown, then lets them back', () => {
    const { ledger, clock } = make({ limits: { maxBlockedPerHour: 3, blockCooldownMinutes: 15 } });
    for (let i = 0; i < 3; i++) {
      ledger.admit('bad');
      ledger.recordBlocked('bad');
    }
    expect(() => ledger.admit('bad')).toThrowError(/refused/);
    ledger.admit('good');
    clock.now += 16 * 60_000;
    ledger.admit('bad');
  });

  it('ignores blocks older than an hour', () => {
    const { ledger, clock } = make({ limits: { maxBlockedPerHour: 2 } });
    ledger.recordBlocked('u1');
    clock.now += 2 * HOUR;
    ledger.recordBlocked('u1');
    ledger.admit('u1');
  });
});
