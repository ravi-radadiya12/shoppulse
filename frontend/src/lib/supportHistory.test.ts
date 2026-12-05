import { beforeEach, describe, expect, it } from 'vitest';
import {
  addSupportEntry,
  clearSupportHistory,
  deleteSupportEntry,
  loadSupportHistory,
  MAX_SUPPORT_HISTORY,
} from './supportHistory';

const entry = (n: number) => ({ customerMessage: `q${n}`, draft: `d${n}`, sources: [] });

describe('supportHistory', () => {
  beforeEach(() => clearSupportHistory());

  it('adds newest first, deletes, and caps the list', () => {
    addSupportEntry(entry(1));
    const list = addSupportEntry(entry(2));
    expect(list.map((e) => e.customerMessage)).toEqual(['q2', 'q1']);
    expect(deleteSupportEntry(list[0]?.id ?? '').map((e) => e.customerMessage)).toEqual(['q1']);
    for (let i = 0; i < MAX_SUPPORT_HISTORY + 5; i++) addSupportEntry(entry(i));
    expect(loadSupportHistory()).toHaveLength(MAX_SUPPORT_HISTORY);
  });

  it('wipes corrupt data', () => {
    sessionStorage.setItem('shoppulse.supportHistory', 'nope');
    expect(loadSupportHistory()).toEqual([]);
    expect(sessionStorage.getItem('shoppulse.supportHistory')).toBeNull();
  });
});
