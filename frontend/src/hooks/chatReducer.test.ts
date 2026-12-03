import { describe, expect, it } from 'vitest';
import { chatReducer, initialChatState, type ChatState } from './chatReducer';

const started = (): ChatState =>
  chatReducer(initialChatState, { type: 'send', userId: 'u1', assistantId: 'a1', text: 'Hi' });
const last = (s: ChatState) => s.messages[s.messages.length - 1]!;

describe('chatReducer', () => {
  it('adds a user message and a streaming assistant message on send', () => {
    const s = started();
    expect(s.streaming).toBe(true);
    expect(s.messages.map((m) => m.role)).toEqual(['user', 'assistant']);
    expect(last(s).status).toBe('streaming');
  });

  it('appends text deltas', () => {
    let s = started();
    s = chatReducer(s, { type: 'event', event: { type: 'text', delta: 'Hel' } });
    s = chatReducer(s, { type: 'event', event: { type: 'text', delta: 'lo' } });
    expect(last(s).text).toBe('Hello');
  });

  it('tracks tool start and end', () => {
    let s = started();
    s = chatReducer(s, {
      type: 'event',
      event: { type: 'tool_start', id: 't1', name: 'get_top_products' },
    });
    expect(last(s).toolCalls[0]).toMatchObject({ status: 'running' });
    s = chatReducer(s, { type: 'event', event: { type: 'tool_end', id: 't1', ok: true, ms: 120 } });
    expect(last(s).toolCalls[0]).toMatchObject({ status: 'ok', durationMs: 120 });
    s = chatReducer(s, {
      type: 'event',
      event: { type: 'tool_start', id: 't2', name: 'create_chart' },
    });
    s = chatReducer(s, { type: 'event', event: { type: 'tool_end', id: 't2', ok: false, ms: 5 } });
    expect(last(s).toolCalls[1]?.status).toBe('error');
  });

  it('attaches artifacts to the assistant message', () => {
    let s = started();
    s = chatReducer(s, {
      type: 'event',
      event: {
        type: 'artifact',
        artifact: { kind: 'sources', items: [{ document: 'Returns', section: 'Sale items' }] },
      },
    });
    expect(last(s).artifacts).toHaveLength(1);
  });

  it('records trace steps with tool args and cost', () => {
    const s = chatReducer(started(), {
      type: 'event',
      event: {
        type: 'trace',
        step: 1,
        model: 'claude-haiku-5-5',
        inputTokens: 100,
        outputTokens: 20,
        durationMs: 300,
        toolNames: ['get_top_products'],
        tools: [{ name: 'get_top_products', args: 'limit=5', ok: true, ms: 40 }],
        costUsd: 0.001,
      },
    });
    expect(s.trace[0]).toMatchObject({ step: 1, tools: [{ args: 'limit=5' }], costUsd: 0.001 });
  });

  it('marks the message as errored and stops streaming', () => {
    const s = chatReducer(started(), {
      type: 'event',
      event: { type: 'error', code: 'timeout', message: 'Took too long.' },
    });
    expect(s.streaming).toBe(false);
    expect(last(s)).toMatchObject({ status: 'error', errorMessage: 'Took too long.' });
  });

  it('finishes on done, keeps an earlier error, and adds cost', () => {
    const done = {
      type: 'done',
      conversationId: '11111111-1111-4111-8111-111111111111',
      usage: { inputTokens: 1, outputTokens: 1 },
      costUsd: 0.5,
    } as const;
    const ok = chatReducer(started(), { type: 'event', event: done });
    expect(last(ok).status).toBe('done');
    expect(ok.streaming).toBe(false);
    expect(ok.totalCostUsd).toBe(0.5);

    let failed = chatReducer(started(), {
      type: 'event',
      event: { type: 'error', code: 'x', message: 'bad' },
    });
    failed = chatReducer(failed, { type: 'event', event: done });
    expect(last(failed).status).toBe('error');
  });

  it('retry replaces the failed assistant message; reset clears everything', () => {
    let s = chatReducer(started(), { type: 'fail', message: 'down' });
    s = chatReducer(s, { type: 'retry', assistantId: 'a2' });
    expect(s.messages.map((m) => m.id)).toEqual(['u1', 'a2']);
    expect(s.streaming).toBe(true);
    expect(chatReducer(s, { type: 'reset' })).toEqual(initialChatState);
  });
});
