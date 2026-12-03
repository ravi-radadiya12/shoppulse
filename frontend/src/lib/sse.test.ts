import { describe, expect, it, vi } from 'vitest';
import type { ChatEvent } from '@shoppulse/shared';
import { createSseParser, readSseStream } from './sse';

const frame = (event: unknown) => `event: x\ndata: ${JSON.stringify(event)}\n\n`;

function collect() {
  const events: ChatEvent[] = [];
  return { events, parser: createSseParser((e) => events.push(e)) };
}

describe('SSE parser', () => {
  it('buffers a frame split across chunks', () => {
    const { events, parser } = collect();
    const text = frame({ type: 'text', delta: 'Hello' });
    parser.push(text.slice(0, 15));
    expect(events).toHaveLength(0);
    parser.push(text.slice(15));
    expect(events).toEqual([{ type: 'text', delta: 'Hello' }]);
  });

  it('handles several events in one chunk and ignores ping comments', () => {
    const { events, parser } = collect();
    parser.push(
      `: ping\n\n${frame({ type: 'text', delta: 'a' })}${frame({ type: 'tool_start', id: '1', name: 'create_chart' })}`,
    );
    expect(events.map((e) => e.type)).toEqual(['text', 'tool_start']);
  });

  it('joins multi-line data fields', () => {
    const { events, parser } = collect();
    parser.push('event: text\ndata: {"type":"text",\ndata: "delta":"hi"}\n\n');
    expect(events).toEqual([{ type: 'text', delta: 'hi' }]);
  });

  it('skips malformed and schema-invalid events with a warning', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { events, parser } = collect();
    parser.push('data: {not json}\n\n');
    parser.push(frame({ type: 'nope' }));
    parser.push(frame({ type: 'text', delta: 'ok' }));
    expect(events).toEqual([{ type: 'text', delta: 'ok' }]);
    expect(warn).toHaveBeenCalledTimes(2);
    warn.mockRestore();
  });

  it('reads a ReadableStream, including CRLF line endings', async () => {
    const encoder = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode('data: {"type":"text","delta":"a"}\r\n'));
        controller.enqueue(encoder.encode('\r\ndata: {"type":"text","delta":"b"}\n\n'));
        controller.close();
      },
    });
    const events: ChatEvent[] = [];
    await readSseStream(body, (e) => events.push(e));
    expect(events).toEqual([
      { type: 'text', delta: 'a' },
      { type: 'text', delta: 'b' },
    ]);
  });
});
