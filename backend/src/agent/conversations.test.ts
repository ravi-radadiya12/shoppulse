import type { MessageParam } from '@anthropic-ai/sdk/resources/messages';
import { describe, expect, it } from 'vitest';
import { NotFoundError } from '../errors.js';
import { ConversationStore, compactToolResults, trimHistory } from './conversations.js';
import { ResultStore } from './resultStore.js';

const user = (content: string): MessageParam => ({ role: 'user', content });
const assistantText = (t: string): MessageParam => ({
  role: 'assistant',
  content: [{ type: 'text', text: t }],
});
const toolUse = (id: string): MessageParam => ({
  role: 'assistant',
  content: [{ type: 'tool_use', id, name: 'echo', input: {} }],
});
const toolResult = (id: string, content: string): MessageParam => ({
  role: 'user',
  content: [{ type: 'tool_result', tool_use_id: id, content }],
});

describe('trimHistory', () => {
  it('keeps everything under the limit', () => {
    const msgs = [user('a'), assistantText('b')];
    expect(trimHistory(msgs, 12)).toEqual(msgs);
  });

  it('never starts inside a tool_use / tool_result pair', () => {
    const msgs = [
      user('q1'),
      toolUse('t1'),
      toolResult('t1', '{}'),
      assistantText('a1'),
      user('q2'),
      assistantText('a2'),
    ];
    // Cutting to the last 4 would start at the tool_result; the pair is dropped whole.
    const trimmed = trimHistory(msgs, 4);
    expect(trimmed[0]).toEqual(user('q2'));
    const ids = (m: MessageParam, type: string) =>
      Array.isArray(m.content) ? m.content.filter((b) => b.type === type).length : 0;
    expect(trimmed.reduce((n, m) => n + ids(m, 'tool_use'), 0)).toBe(
      trimmed.reduce((n, m) => n + ids(m, 'tool_result'), 0),
    );
  });

  it('keeps a pair together when the cut falls just before it', () => {
    const msgs = [
      assistantText('old'),
      user('q'),
      toolUse('t1'),
      toolResult('t1', '{}'),
      assistantText('a'),
    ];
    const trimmed = trimHistory(msgs, 4);
    expect(trimmed.map((m) => m.role)).toEqual(['user', 'assistant', 'user', 'assistant']);
  });

  it('trims a long history to a valid start', () => {
    const msgs: MessageParam[] = [];
    for (let i = 0; i < 20; i++) msgs.push(user(`q${i}`), assistantText(`a${i}`));
    const trimmed = trimHistory(msgs, 12);
    expect(trimmed).toHaveLength(12);
    expect(trimmed[0]?.role).toBe('user');
  });
});

describe('compactToolResults', () => {
  it('replaces stored results with a short summary and truncates other long ones', () => {
    const results = new ResultStore();
    const rows = Array.from({ length: 30 }, (_, i) => ({ n: i }));
    const id = results.save('get_top_products', { limit: 30 }, rows);
    const msgs = [
      toolResult('a', JSON.stringify({ result_id: id, rows })),
      toolResult('b', 'x'.repeat(5000)),
    ];
    const out = compactToolResults(msgs, results);
    const first = (out[0]!.content as { content: string }[])[0]!;
    const parsed = JSON.parse(first.content) as {
      row_count: number;
      rows: unknown[];
      tool: string;
    };
    expect(parsed).toMatchObject({ row_count: 30, tool: 'get_top_products' });
    expect(parsed.rows).toHaveLength(10);
    const second = (out[1]!.content as { content: string }[])[0]!;
    expect(second.content.length).toBeLessThan(1600);
    // the input is not mutated
    expect((msgs[1]!.content as { content: string }[])[0]!.content).toHaveLength(5000);
  });
});

describe('ConversationStore', () => {
  it("returns NotFound for another user's conversation", () => {
    const store = new ConversationStore();
    store.getOrCreate('c1', 'alice');
    expect(() => store.getOrCreate('c1', 'bob')).toThrow(NotFoundError);
    expect(store.getOrCreate('c1', 'alice').ownerId).toBe('alice');
  });

  it('evicts conversations after the TTL', () => {
    let now = 0;
    const store = new ConversationStore(() => now, 1000);
    store.getOrCreate('c1', 'alice');
    now = 5000;
    // a new owner can reuse the id once the old conversation expired
    expect(store.getOrCreate('c1', 'bob').ownerId).toBe('bob');
  });
});

describe('ResultStore', () => {
  it('numbers results r1, r2 and expires them after the TTL', () => {
    let now = 0;
    const store = new ResultStore(() => now, 1000);
    expect(store.save('t', {}, [])).toBe('r1');
    expect(store.save('t', {}, [])).toBe('r2');
    expect(store.get('r1')?.tool).toBe('t');
    now = 2000;
    expect(store.get('r1')).toBeUndefined();
    expect(store.save('t', {}, [])).toBe('r3');
  });
});
