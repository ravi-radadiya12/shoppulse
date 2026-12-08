import type { Response } from 'express';
import type { ChatEvent } from '@shoppulse/shared';

export interface SseWriter {
  /** Sends one typed event. Ignored once the connection is closed. */
  emit(event: ChatEvent): void;
  /** Stops the heartbeat and ends the response. Safe to call more than once. */
  close(): void;
  readonly closed: boolean;
}

export const HEARTBEAT_MS = 15_000;

/**
 * Server-sent events over a plain Express response (plan §9.3). Only the typed shared events are
 * accepted. `no-transform` and `X-Accel-Buffering` keep proxies from compressing or buffering the
 * stream; the app mounts no compression middleware.
 */
export function createSseWriter(res: Response, heartbeatMs = HEARTBEAT_MS): SseWriter {
  res.status(200);
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();

  let closed = false;
  const write = (chunk: string): void => {
    if (closed || res.writableEnded || res.destroyed) return;
    res.write(chunk);
  };

  const timer = setInterval(() => write(': ping\n\n'), heartbeatMs);
  timer.unref();
  res.on('close', () => {
    closed = true;
    clearInterval(timer);
  });

  // [FLOW 1.9] Wire format: one frame per event, `event: <type>\ndata: <json>\n\n`. Event types
  // [FLOW 1.9]   (shared/src/chat/events.ts): text, tool_start, tool_end, artifact, trace, error, done.
  // [FLOW 1.9]   `: ping` comment frames every 15s keep proxies from closing an idle stream.
  // [FLOW 1.9]   The browser reads this in lib/sse.ts (FLOW 1.10).
  return {
    emit(event) {
      write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
    },
    close() {
      if (closed && res.writableEnded) return;
      clearInterval(timer);
      closed = true;
      if (!res.writableEnded) res.end();
    },
    get closed() {
      return closed;
    },
  };
}
