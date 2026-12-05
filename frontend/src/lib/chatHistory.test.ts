import { beforeEach, describe, expect, it } from 'vitest';
import type { ChatMessage } from '../hooks/chatReducer';
import { clearChats, deleteChat, loadChats, MAX_STORED_CHATS, saveChat } from './chatHistory';

function msg(over: Partial<ChatMessage>): ChatMessage {
  return {
    id: 'm',
    role: 'assistant',
    text: '',
    toolCalls: [],
    artifacts: [],
    status: 'done',
    ...over,
  };
}

function state(question: string, answer = 'Answer') {
  return {
    messages: [msg({ id: 'u', role: 'user', text: question }), msg({ id: 'a', text: answer })],
    trace: [],
    totalCostUsd: 0.01,
  };
}

describe('chatHistory', () => {
  beforeEach(() => clearChats());

  it('round-trips and upserts by id', () => {
    saveChat('c1', state('Top products?'));
    saveChat('c1', state('Top products?', 'Updated'));
    const chats = loadChats();
    expect(chats).toHaveLength(1);
    expect(chats[0]?.title).toBe('Top products?');
    expect(chats[0]?.messages[1]?.text).toBe('Updated');
  });

  it('does not save a chat with no user message', () => {
    saveChat('c1', { messages: [], trace: [], totalCostUsd: 0 });
    expect(loadChats()).toEqual([]);
  });

  it('settles streaming messages and running tool calls', () => {
    saveChat('c1', {
      messages: [
        msg({ id: 'u', role: 'user', text: 'q' }),
        msg({ status: 'streaming', toolCalls: [{ id: 't', name: 'x', status: 'running' }] }),
      ],
      trace: [],
      totalCostUsd: 0,
    });
    const saved = loadChats()[0]?.messages[1];
    expect(saved?.status).toBe('error');
    expect(saved?.toolCalls[0]?.status).toBe('error');
  });

  it('truncates long titles and keeps only the newest chats', () => {
    saveChat('long', state('x'.repeat(200)));
    expect(loadChats()[0]?.title.length).toBeLessThanOrEqual(50);
    for (let i = 0; i < MAX_STORED_CHATS + 5; i++) saveChat(`c${i}`, state(`q${i}`));
    expect(loadChats()).toHaveLength(MAX_STORED_CHATS);
  });

  it('wipes corrupt data', () => {
    sessionStorage.setItem('shoppulse.chats', '{nope');
    expect(loadChats()).toEqual([]);
    expect(sessionStorage.getItem('shoppulse.chats')).toBeNull();
  });

  it('deletes and clears', () => {
    saveChat('a', state('one'));
    saveChat('b', state('two'));
    deleteChat('a');
    expect(loadChats().map((c) => c.id)).toEqual(['b']);
    clearChats();
    expect(loadChats()).toEqual([]);
  });
});
