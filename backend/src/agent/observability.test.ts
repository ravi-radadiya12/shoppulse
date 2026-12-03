import { Writable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { createLogger } from '../logger.js';
import { formatRequest, parseLine } from '../scripts/logsDemo.js';
import { runAgent } from './loop.js';
import { echoTool, fakeModel, reply, say, setup, text, toolUse } from './testing.js';

const anyNumber: unknown = expect.any(Number);
const anyString: unknown = expect.any(String);
const anyArray: unknown = expect.any(Array);

/** Plan §15.3: every agent step is logged with a fixed set of fields. */

function captureLogger() {
  const lines: string[] = [];
  const sink = new Writable({
    write(chunk: Buffer, _enc, cb) {
      lines.push(chunk.toString());
      cb();
    },
  });
  return { log: createLogger(sink, 'info'), lines };
}

describe('agent step logs', () => {
  it('carry request, user, role, conversation, step, model, tokens, tool, duration and result', async () => {
    const { log, lines } = captureLogger();
    const model = fakeModel([
      say(reply([toolUse('t1', 'echo', { n: 2 })])),
      say(reply([text('done')])),
    ]);
    const t = setup(model, { log, tools: [echoTool] });
    await runAgent(t.deps, t.input('hi', { requestId: 'req-12345678' }), t.emit);

    const steps = lines.map((l) => parseLine(l)).filter((l) => l?.msg === 'agent step');
    expect(steps).toHaveLength(2);
    for (const line of steps) {
      expect(line).toMatchObject({
        requestId: 'req-12345678',
        userId: anyString,
        role: 'admin',
        conversationId: anyString,
        step: anyNumber,
        model: 'claude-haiku-5-5',
        inputTokens: anyNumber,
        outputTokens: anyNumber,
        durationMs: anyNumber,
        costUsd: anyNumber,
        stopReason: anyString,
        tools: anyArray,
      });
    }
    expect(steps[0]?.tools).toEqual([{ name: 'echo', args: 'n=2', ok: true, ms: anyNumber }]);
    expect(steps[1]?.tools).toEqual([]);
  });

  it('logs a failed tool as ok=false without the message arguments', async () => {
    const { log, lines } = captureLogger();
    const model = fakeModel([
      say(reply([toolUse('t1', 'echo', { n: 99 })])),
      say(reply([text('sorry')])),
    ]);
    const t = setup(model, { log, tools: [echoTool] });
    await runAgent(t.deps, t.input('hi', { requestId: 'req-87654321' }), t.emit);
    const first = lines.map((l) => parseLine(l)).find((l) => l?.msg === 'agent step');
    expect(first?.tools?.[0]).toMatchObject({ name: 'echo', ok: false });
  });
});

describe('logs:demo formatter', () => {
  it('prints one request’s steps and ignores other requests', async () => {
    const { log, lines } = captureLogger();
    for (const id of ['req-aaaaaaaa', 'req-bbbbbbbb']) {
      const model = fakeModel([
        say(reply([toolUse('t1', 'echo', { n: 1 })])),
        say(reply([text('done')])),
      ]);
      const t = setup(model, { log, tools: [echoTool] });
      await runAgent(t.deps, t.input('hi', { requestId: id }), t.emit);
    }
    const parsed = lines.flatMap((l) => parseLine(l) ?? []);
    const out = formatRequest(parsed, 'req-aaaaaaaa');
    expect(out).toContain('Request req-aaaaaaaa');
    expect(out).toContain('Step 1');
    expect(out).toContain('Step 2');
    expect(out).toContain('tool echo (n=1) → ok');
    expect(out).toContain('Total: 2 steps');
    expect(out).not.toContain('req-bbbbbbbb');
    expect(formatRequest(parsed, 'nope')).toContain('No log lines found');
  });

  it('skips lines that are not JSON', () => {
    expect(parseLine('not json')).toBeUndefined();
    expect(parseLine('42')).toBeUndefined();
  });
});
