import { useCallback, useEffect, useReducer, useRef } from 'react';
import { MAX_MESSAGE_CHARS, type ChatFeedbackRequest } from '@shoppulse/shared';
import { handleUnauthorized } from '../lib/apiClient';
import { readSseStream } from '../lib/sse';
import { getToken } from '../lib/session';
import { chatReducer, initialChatState } from './chatReducer';

const GENERIC_ERROR = 'Something went wrong. Please try again.';

async function errorMessageFor(res: Response): Promise<string> {
  try {
    const body: unknown = await res.json();
    if (typeof body === 'object' && body !== null && 'error' in body) {
      const err = body.error;
      if (typeof err === 'object' && err !== null && 'message' in err) {
        const message = err.message;
        if (typeof message === 'string') return message;
      }
    }
  } catch {
    // not JSON
  }
  return GENERIC_ERROR;
}

/** Chat state and streaming. The conversation id and messages live in memory only. */
export function useChatStream() {
  const [state, dispatch] = useReducer(chatReducer, initialChatState);
  const conversationId = useRef<string>(crypto.randomUUID());
  const abort = useRef<AbortController | null>(null);
  const lastUserText = useRef<string>('');

  const run = useCallback(async (text: string) => {
    const controller = new AbortController();
    abort.current = controller;
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'text/event-stream',
          Authorization: `Bearer ${getToken() ?? ''}`,
        },
        body: JSON.stringify({ conversationId: conversationId.current, message: text }),
        signal: controller.signal,
      });
      if (res.status === 401) {
        handleUnauthorized();
        dispatch({ type: 'fail', message: 'Your session expired. Please sign in again.' });
        return;
      }
      if (!res.ok || !res.body) {
        dispatch({ type: 'fail', message: await errorMessageFor(res) });
        return;
      }
      let finished = false;
      await readSseStream(res.body, (event) => {
        if (event.type === 'done' || event.type === 'error') finished = true;
        dispatch({ type: 'event', event });
      });
      if (!finished) dispatch({ type: 'fail', message: 'The connection was interrupted.' });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      dispatch({ type: 'fail', message: 'Cannot reach the server. Check your connection.' });
    } finally {
      if (abort.current === controller) abort.current = null;
    }
  }, []);

  const send = useCallback(
    (raw: string) => {
      const text = raw.trim();
      if (!text || text.length > MAX_MESSAGE_CHARS || abort.current) return;
      lastUserText.current = text;
      dispatch({
        type: 'send',
        userId: crypto.randomUUID(),
        assistantId: crypto.randomUUID(),
        text,
      });
      void run(text);
    },
    [run],
  );

  const stop = useCallback(() => {
    abort.current?.abort();
    abort.current = null;
    dispatch({ type: 'abort' });
  }, []);

  const retry = useCallback(() => {
    if (!lastUserText.current || abort.current) return;
    dispatch({ type: 'retry', assistantId: crypto.randomUUID() });
    void run(lastUserText.current);
  }, [run]);

  const newChat = useCallback(() => {
    abort.current?.abort();
    abort.current = null;
    conversationId.current = crypto.randomUUID();
    lastUserText.current = '';
    dispatch({ type: 'reset' });
  }, []);

  /** Thumbs up or down on an answer. Fire and forget: a failure must not disturb the chat. */
  const sendFeedback = useCallback((messageId: string, rating: ChatFeedbackRequest['rating']) => {
    const body: ChatFeedbackRequest = {
      conversationId: conversationId.current,
      messageId,
      rating,
    };
    void fetch('/api/chat/feedback', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${getToken() ?? ''}`,
      },
      body: JSON.stringify(body),
    }).catch(() => undefined);
  }, []);

  useEffect(() => () => abort.current?.abort(), []);

  return { state, send, stop, retry, newChat, sendFeedback };
}
