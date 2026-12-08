import { chatEventSchema, type ChatEvent } from '@shoppulse/shared';

/**
 * Incremental parser for the chat SSE stream. Frames end with a blank line; a chunk may hold
 * several frames or half of one, so unfinished text stays in a buffer. Comment lines (": ping")
 * are ignored, multi-line `data:` fields are joined with newlines, and events that fail the
 * shared schema are skipped with a warning.
 */
export function createSseParser(onEvent: (event: ChatEvent) => void): {
  push(chunk: string): void;
  flush(): void;
} {
  let buffer = '';

  // [FLOW 1.10.1] One SSE frame -> one validated ChatEvent. Skips `: ping` heartbeats, joins
  // [FLOW 1.10.1]   `data:` lines, JSON.parse, then chatEventSchema.safeParse (shared/src/chat/
  // [FLOW 1.10.1]   events.ts). The backend only type-checks events at compile time, so THIS is
  // [FLOW 1.10.1]   where a malformed event is dropped. Valid events -> onEvent (useChatStream).
  const handleFrame = (frame: string): void => {
    const data: string[] = [];
    for (const rawLine of frame.split('\n')) {
      const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine;
      if (line === '' || line.startsWith(':')) continue;
      if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''));
    }
    if (data.length === 0) return;
    let json: unknown;
    try {
      json = JSON.parse(data.join('\n'));
    } catch {
      console.warn('Skipping SSE frame with invalid JSON');
      return;
    }
    const parsed = chatEventSchema.safeParse(json);
    if (!parsed.success) {
      console.warn('Skipping SSE event that does not match the shared schema');
      return;
    }
    onEvent(parsed.data);
  };

  // [FLOW 1.10.2] Network chunks do not align with frames: buffer text and split on blank
  // [FLOW 1.10.2]   lines (\n\n); the last partial frame stays in the buffer until more arrives.
  const drain = (final: boolean): void => {
    const normalized = buffer.replace(/\r\n/g, '\n');
    const frames = normalized.split('\n\n');
    buffer = final ? '' : (frames.pop() ?? '');
    for (const frame of frames) handleFrame(frame);
  };

  return {
    push(chunk) {
      buffer += chunk;
      drain(false);
    },
    flush() {
      drain(true);
    },
  };
}

/** Reads a fetch body to the end, calling `onEvent` for each valid event. */
export async function readSseStream(
  body: ReadableStream<Uint8Array>,
  onEvent: (event: ChatEvent) => void,
): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  const parser = createSseParser(onEvent);
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parser.push(decoder.decode(value, { stream: true }));
  }
  parser.push(decoder.decode());
  parser.flush();
}
