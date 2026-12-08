import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { MAX_MESSAGE_CHARS, type ChatFeedbackRequest } from '@shoppulse/shared';
import { handleUnauthorized } from '../lib/apiClient';
import { readSseStream } from '../lib/sse';
import { deleteChat as removeChat, loadChats, saveChat, type StoredChat } from '../lib/chatHistory';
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

/**
 * Chat state and streaming. Finished chats are saved in sessionStorage (browser only, never the
 * backend). After a reload the latest saved chat is shown read-only; only a chat started in this
 * page load can be continued.
 */
export function useChatStream() {
  const [initial] = useState<StoredChat | null>(() => loadChats()[0] ?? null);
  const [firstId] = useState(() => crypto.randomUUID());
  const [state, dispatch] = useReducer(chatReducer, initial, (c) =>
    c
      ? { messages: c.messages, trace: c.trace, totalCostUsd: c.totalCostUsd, streaming: false }
      : initialChatState,
  );
  const [activeId, setActiveId] = useState(initial?.id ?? firstId);
  const [readOnly, setReadOnly] = useState(initial !== null);
  const [, setVersion] = useState(0);
  const conversationId = useRef<string>(firstId);
  const abort = useRef<AbortController | null>(null);
  const lastUserText = useRef<string>('');

  // [FLOW 1.4] Open the streaming request. Chat uses raw fetch (not apiFetch / react-query)
  // [FLOW 1.4]   because the response is an SSE stream, not JSON. The Bearer token comes from
  // [FLOW 1.4]   sessionStorage (lib/session.ts, see FLOW 4.7.1). Vite proxies /api to :3001.
  // [FLOW 1.4]   Body matches chatRequestSchema. -> backend routes/index.ts mount `/chat` (FLOW 1.5).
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
      // [FLOW 1.10] The 200 response body is an SSE stream. readSseStream (lib/sse.ts) decodes
      // [FLOW 1.10]   bytes, splits frames, and Zod-validates each with chatEventSchema, then calls
      // [FLOW 1.10]   this callback once per event. Each event goes to the reducer (FLOW 1.11).
      // [FLOW 1.10]   `finished` flags a clean end (done/error) vs a dropped connection.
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
      // [FLOW 1.2] Validate again (hook can be called from suggested prompts too), remember the
      // [FLOW 1.2]   text for Retry, then dispatch 'send' (FLOW 1.3) to show the user bubble and
      // [FLOW 1.2]   an empty streaming assistant bubble immediately. Then run(text) (FLOW 1.4).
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
    setActiveId(conversationId.current);
    setReadOnly(false);
    dispatch({ type: 'reset' });
  }, []);

  /** Show a saved chat, read-only. Ignored while an answer is streaming. */
  const openChat = useCallback((id: string) => {
    if (abort.current) return;
    const chat = loadChats().find((c) => c.id === id);
    if (!chat) return;
    setActiveId(id);
    setReadOnly(true);
    dispatch({ type: 'load', chat });
  }, []);

  const deleteChat = useCallback(
    (id: string) => {
      if (id === activeId && abort.current) return;
      removeChat(id);
      setVersion((v) => v + 1);
      if (id === activeId) newChat();
    },
    [activeId, newChat],
  );

  // [FLOW 1.13] Browser-side history: when streaming settles, saveChat (lib/chatHistory.ts)
  // [FLOW 1.13]   writes the chat to sessionStorage (key shoppulse.chats, max 30 chats). It is
  // [FLOW 1.13]   wiped on logout/401 (lib/session.ts clearSession). Nothing is stored server-side.
  // Save the live chat whenever it settles (not while tokens are streaming in).
  useEffect(() => {
    if (readOnly || state.streaming) return;
    saveChat(conversationId.current, state);
  }, [readOnly, state]);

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

  return {
    state,
    send,
    stop,
    retry,
    newChat,
    sendFeedback,
    openChat,
    deleteChat,
    activeId,
    readOnly,
  };
}
