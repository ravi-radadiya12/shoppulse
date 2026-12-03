import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { ChatMessage } from '../../hooks/chatReducer';
import { MessageBubble } from './MessageBubble';

const message = (text: string): ChatMessage => ({
  id: 'a',
  role: 'assistant',
  text,
  toolCalls: [],
  artifacts: [],
  status: 'done',
});

describe('MessageBubble', () => {
  it('does not render raw HTML such as <script>', () => {
    const { container } = render(
      <MessageBubble
        message={message('Hello <script>alert(1)</script><img src=x onerror=alert(1)> world')}
        onRetry={() => {}}
        canRetry
      />,
    );
    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('img')).toBeNull();
  });

  it('opens links in a new tab safely', () => {
    render(
      <MessageBubble
        message={message('[docs](https://example.com)')}
        onRetry={() => {}}
        canRetry
      />,
    );
    const link = screen.getByRole('link', { name: 'docs' });
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('shows a retry button on error', () => {
    render(
      <MessageBubble
        message={{ ...message(''), status: 'error', errorMessage: 'Boom' }}
        onRetry={() => {}}
        canRetry
      />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Boom');
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });
});
