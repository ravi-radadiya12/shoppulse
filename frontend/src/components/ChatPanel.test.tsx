import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { saveChat } from '../lib/chatHistory';
import { ChatPanel } from './ChatPanel';

function seed(id: string, question: string) {
  saveChat(id, {
    messages: [
      { id: `${id}u`, role: 'user', text: question, toolCalls: [], artifacts: [], status: 'done' },
      {
        id: `${id}a`,
        role: 'assistant',
        text: `Reply to ${question}`,
        toolCalls: [],
        artifacts: [],
        status: 'done',
      },
    ],
    trace: [],
    totalCostUsd: 0,
  });
}

describe('ChatPanel history', () => {
  it('restores the latest saved chat read-only after a reload', () => {
    seed('a', 'First question');
    render(<ChatPanel open onClose={() => {}} />);
    expect(screen.getByText('Reply to First question')).toBeInTheDocument();
    expect(screen.getByText(/read-only/)).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('switches between chats and starts a new one', async () => {
    seed('a', 'First question');
    seed('b', 'Second question');
    render(<ChatPanel open onClose={() => {}} />);
    await userEvent.click(screen.getByRole('button', { name: 'History' }));
    await userEvent.click(screen.getByRole('button', { name: /^First question/ }));
    expect(screen.getByText('Reply to First question')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Start new chat' }));
    expect(screen.getByRole('textbox')).toBeInTheDocument();
  });

  it('deletes a chat from history', async () => {
    seed('a', 'First question');
    render(<ChatPanel open onClose={() => {}} />);
    await userEvent.click(screen.getByRole('button', { name: 'History' }));
    await userEvent.click(screen.getByRole('button', { name: /Delete chat: First question/ }));
    expect(screen.getByText(/No saved chats yet/)).toBeInTheDocument();
  });
});
