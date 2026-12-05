import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { StoredChat } from '../../lib/chatHistory';
import { ChatHistory } from './ChatHistory';

const chat = (id: string, title: string): StoredChat => ({
  id,
  title,
  createdAt: Date.now(),
  updatedAt: Date.now(),
  messages: [{ id: 'u', role: 'user', text: title, toolCalls: [], artifacts: [], status: 'done' }],
  trace: [],
  totalCostUsd: 0,
});

describe('ChatHistory', () => {
  it('lists chats and reports open, delete and new', async () => {
    const onOpen = vi.fn();
    const onDelete = vi.fn();
    const onNewChat = vi.fn();
    render(
      <ChatHistory
        chats={[chat('a', 'Top products'), chat('b', 'Revenue')]}
        activeId="a"
        busy={false}
        onOpen={onOpen}
        onDelete={onDelete}
        onNewChat={onNewChat}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: /^Revenue/ }));
    expect(onOpen).toHaveBeenCalledWith('b');
    await userEvent.click(screen.getByRole('button', { name: 'Delete chat: Top products' }));
    expect(onDelete).toHaveBeenCalledWith('a');
    await userEvent.click(screen.getByRole('button', { name: '+ New chat' }));
    expect(onNewChat).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /^Top products/ })).toHaveAttribute(
      'aria-current',
      'true',
    );
  });

  it('shows an empty state', () => {
    render(
      <ChatHistory
        chats={[]}
        activeId="x"
        busy={false}
        onOpen={vi.fn()}
        onDelete={vi.fn()}
        onNewChat={vi.fn()}
      />,
    );
    expect(screen.getByText(/No saved chats yet/)).toBeInTheDocument();
  });
});
