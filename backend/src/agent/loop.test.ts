import { APIConnectionError, RateLimitError } from '@anthropic-ai/sdk';
import { describe, expect, it } from 'vitest';
import { runAgent, STEP_LIMIT_MESSAGE } from './loop.js';
import {
  adminOnlyTool,
  analystUser,
  echoTool,
  fakeModel,
  reply,
  say,
  setup,
  sleepMs,
  slowTool,
  text,
  toolUse,
} from './testing.js';

const types = (events: { type: string }[]) => events.map((e) => e.type);

describe('runAgent', () => {
  it('streams a text-only answer and stores the turn', async () => {
    const model = fakeModel([say(reply([text('Hello there')]))]);
    const t = setup(model);
    const outcome = await runAgent(t.deps, t.input(), t.emit);

    expect(outcome.status).toBe('completed');
    expect(types(t.events)).toEqual(['text', 'text', 'trace']);
    expect(
      t.events
        .filter((e) => e.type === 'text')
        .map((e) => (e as { delta: string }).delta)
        .join(''),
    ).toBe('Hello there');
    expect(t.conversation.messages).toHaveLength(2);
    expect(outcome.trace.steps).toHaveLength(1);
    expect(outcome.trace.totalCostUsd()).toBeGreaterThan(0);
  });

  it('runs tool_use -> tool_result -> final answer', async () => {
    const model = fakeModel([
      say(reply([text('Checking. '), toolUse('t1', 'echo', { n: 3 })])),
      say(reply([text('Done.')])),
    ]);
    const t = setup(model);
    const outcome = await runAgent(t.deps, t.input(), t.emit);

    expect(outcome.status).toBe('completed');
    expect(types(t.events).filter((x) => x !== 'text')).toEqual([
      'tool_start',
      'tool_end',
      'trace',
      'trace',
    ]);
    const second = model.requests[1]!;
    const last = second.messages.at(-1)!;
    expect(last.role).toBe('user');
    const block = (
      last.content as { type: string; tool_use_id: string; content: string; is_error?: boolean }[]
    )[0]!;
    expect(block).toMatchObject({ type: 'tool_result', tool_use_id: 't1' });
    expect(JSON.parse(block.content)).toMatchObject({ result_id: 'r1', n: 3 });
    expect(block.is_error).toBeUndefined();
    expect(outcome.trace.steps[0]?.tools[0]).toMatchObject({
      name: 'echo',
      ok: true,
      argsSummary: 'n=3',
    });
  });

  it('turns an unknown tool into an is_error result and keeps going', async () => {
    const model = fakeModel([
      say(reply([toolUse('t1', 'drop_tables', {})])),
      say(reply([text('Sorry.')])),
    ]);
    const t = setup(model);
    const outcome = await runAgent(t.deps, t.input(), t.emit);

    expect(outcome.status).toBe('completed');
    const block = (
      model.requests[1]!.messages.at(-1)!.content as { is_error?: boolean; content: string }[]
    )[0]!;
    expect(block.is_error).toBe(true);
    expect(block.content).toContain('Unknown tool "drop_tables"');
    expect(t.events.find((e) => e.type === 'tool_end')).toMatchObject({ ok: false });
  });

  it('summarizes a Zod failure as is_error with the field name', async () => {
    const model = fakeModel([
      say(reply([toolUse('t1', 'echo', { n: 99 })])),
      say(reply([text('Fixed.')])),
    ]);
    const t = setup(model);
    await runAgent(t.deps, t.input(), t.emit);
    const block = (
      model.requests[1]!.messages.at(-1)!.content as { is_error?: boolean; content: string }[]
    )[0]!;
    expect(block.is_error).toBe(true);
    expect(block.content).toMatch(/^Invalid arguments\. n: /);
  });

  it('denies a tool the role may not use', async () => {
    const model = fakeModel([
      say(reply([toolUse('t1', 'admin_only', {})])),
      say(reply([text('Not allowed.')])),
    ]);
    const t = setup(model, { tools: [adminOnlyTool] }, analystUser);
    await runAgent(t.deps, t.input(), t.emit);
    const block = (
      model.requests[1]!.messages.at(-1)!.content as { is_error?: boolean; content: string }[]
    )[0]!;
    expect(block.is_error).toBe(true);
    expect(block.content).toContain('Access denied');
    expect(block.content).not.toContain('secret');
  });

  it('stops a tool that exceeds the timeout', async () => {
    const model = fakeModel([
      say(reply([toolUse('t1', 'slow', {})])),
      say(reply([text('Too slow.')])),
    ]);
    const t = setup(model, { tools: [slowTool(300)], limits: { toolTimeoutMs: 50 } });
    await runAgent(t.deps, t.input(), t.emit);
    const block = (
      model.requests[1]!.messages.at(-1)!.content as { is_error?: boolean; content: string }[]
    )[0]!;
    expect(block.is_error).toBe(true);
    expect(block.content).toContain('took longer than');
  });

  it('runs two tool calls in the same turn in parallel', async () => {
    const model = fakeModel([
      say(reply([toolUse('a', 'slow', {}), toolUse('b', 'slow', {})])),
      say(reply([text('Both done.')])),
    ]);
    const t = setup(model, { tools: [slowTool(150)] });
    const started = Date.now();
    await runAgent(t.deps, t.input(), t.emit);
    const elapsed = Date.now() - started;
    expect(elapsed).toBeLessThan(280);
    expect(t.events.filter((e) => e.type === 'tool_end')).toHaveLength(2);
  });

  it('emits a step_limit error after the maximum number of steps', async () => {
    const loopStep = say(reply([toolUse('t', 'echo', { n: 1 })]));
    const model = fakeModel(Array.from({ length: 10 }, () => loopStep));
    const t = setup(model, { limits: { maxAgentSteps: 3 } });
    const outcome = await runAgent(t.deps, t.input(), t.emit);

    expect(outcome.status).toBe('step_limit');
    expect(model.requests).toHaveLength(3);
    expect(t.events.at(-1)).toEqual({
      type: 'error',
      code: 'step_limit',
      message: STEP_LIMIT_MESSAGE,
    });
    expect(t.conversation.messages).toHaveLength(0); // a failed turn is not stored
  });

  it('stops when the request is aborted', async () => {
    const t = setup(
      fakeModel([
        () => {
          const response = reply([toolUse('t1', 'slow', {})]);
          setTimeout(() => t.controller.abort(), 20);
          return response;
        },
        say(reply([text('should never run')])),
      ]),
      { tools: [slowTool(1000)] },
    );
    const started = Date.now();
    const outcome = await runAgent(t.deps, t.input(), t.emit);

    expect(outcome.status).toBe('aborted');
    expect(Date.now() - started).toBeLessThan(500);
    expect(types(t.events)).not.toContain('error');
    expect(t.conversation.messages).toHaveLength(0);
  });

  it('adds a note when the answer is cut off by max_tokens', async () => {
    const model = fakeModel([say(reply([text('Partial answer')], 'max_tokens'))]);
    const t = setup(model);
    const outcome = await runAgent(t.deps, t.input(), t.emit);
    expect(outcome.status).toBe('completed');
    const all = t.events
      .filter((e) => e.type === 'text')
      .map((e) => (e as { delta: string }).delta)
      .join('');
    expect(all).toContain('Partial answer');
    expect(all).toContain('cut off');
  });

  it('drops a tool_use cut off by max_tokens so the stored history stays valid (R04-02)', async () => {
    const model = fakeModel([
      say(reply([text('Let me'), toolUse('tu_1', 'echo', { n: 1 })], 'max_tokens')),
    ]);
    const t = setup(model);
    const outcome = await runAgent(t.deps, t.input(), t.emit);
    expect(outcome.status).toBe('completed');
    const last = t.conversation.messages.at(-1)!;
    expect(last.role).toBe('assistant');
    expect(JSON.stringify(last.content)).not.toContain('tool_use');
  });

  it('never stores an empty assistant message after a refusal (R04-03)', async () => {
    const model = fakeModel([say(reply([], 'refusal'))]);
    const t = setup(model);
    const outcome = await runAgent(t.deps, t.input(), t.emit);
    expect(outcome.status).toBe('completed');
    const last = t.conversation.messages.at(-1)!;
    expect(last.role).toBe('assistant');
    expect(Array.isArray(last.content) && last.content.length > 0).toBe(true);
    expect(types(t.events)).toContain('text');
  });

  it('retries rate-limit errors twice, then reports a model error', async () => {
    const fail = () => {
      throw new RateLimitError(429, undefined, 'rate limited', new Headers());
    };
    const model = fakeModel([fail, fail, fail]);
    const t = setup(model);
    const outcome = await runAgent(t.deps, t.input(), t.emit);
    expect(outcome.status).toBe('error');
    expect(model.requests).toHaveLength(3);
    expect(t.events.at(-1)).toMatchObject({ type: 'error', code: 'model_error' });
  });

  it('recovers when a retry succeeds', async () => {
    const model = fakeModel([
      () => {
        throw new APIConnectionError({ message: 'network down' });
      },
      say(reply([text('Back again')])),
    ]);
    const t = setup(model);
    const outcome = await runAgent(t.deps, t.input(), t.emit);
    expect(outcome.status).toBe('completed');
    expect(model.requests).toHaveLength(2);
  });

  it('does not retry once text has been streamed', async () => {
    const model = fakeModel([
      (_req, { onText }) => {
        onText('half a sentence');
        throw new APIConnectionError({ message: 'dropped' });
      },
      say(reply([text('duplicate')])),
    ]);
    const t = setup(model);
    const outcome = await runAgent(t.deps, t.input(), t.emit);
    expect(outcome.status).toBe('error');
    expect(model.requests).toHaveLength(1);
  });

  it('does not leak unexpected error details to the model', async () => {
    const boom = {
      ...echoTool,
      execute: () => Promise.reject(new Error('select * from secrets -- stack trace here')),
    };
    const model = fakeModel([
      say(reply([toolUse('t1', 'echo', { n: 1 })])),
      say(reply([text('ok')])),
    ]);
    const t = setup(model, { tools: [boom] });
    await runAgent(t.deps, t.input(), t.emit);
    const block = (model.requests[1]!.messages.at(-1)!.content as { content: string }[])[0]!;
    expect(block.content).not.toContain('secrets');
  });

  it('keeps the follow-up history valid across turns', async () => {
    const model = fakeModel([
      say(reply([toolUse('t1', 'echo', { n: 2 })])),
      say(reply([text('First answer')])),
      say(reply([text('Second answer')])),
    ]);
    const t = setup(model);
    await runAgent(t.deps, t.input('one'), t.emit);
    await runAgent(t.deps, t.input('two'), t.emit);
    const sent = model.requests[2]!.messages;
    expect(sent.map((m) => m.role)).toEqual(['user', 'assistant', 'user', 'assistant', 'user']);
    await sleepMs(0);
  });
});
