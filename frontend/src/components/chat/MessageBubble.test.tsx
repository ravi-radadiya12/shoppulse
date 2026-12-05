import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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
  it('renders a blocked javascript: link as plain text, not as an anchor (R09-10)', () => {
    const { container } = render(
      <MessageBubble
        message={message('Click [here](javascript:alert(1)) now')}
        onRetry={() => undefined}
        canRetry={false}
      />,
    );
    expect(container.querySelector('a')).toBeNull();
    expect(container.textContent).toContain('here');
  });

  it('does not render markdown images, which would load a remote URL with no click (R09-01)', () => {
    const { container } = render(
      <MessageBubble
        message={message('Revenue ![x](https://evil.example/p.png?d=secret) done')}
        onRetry={() => undefined}
        canRetry={false}
      />,
    );
    expect(container.querySelector('img')).toBeNull();
    expect(container.innerHTML).not.toContain('evil.example');
  });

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

describe('MessageBubble feedback', () => {
  it('shows no feedback buttons unless a handler is given', () => {
    render(<MessageBubble message={message('Hi')} onRetry={() => {}} canRetry />);
    expect(screen.queryByRole('button', { name: 'Good answer' })).toBeNull();
  });

  it('sends one rating and then disables the buttons', async () => {
    const calls: [string, string][] = [];
    render(
      <MessageBubble
        message={message('Hi')}
        onRetry={() => {}}
        canRetry
        onFeedback={(id, rating) => calls.push([id, rating])}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Bad answer' }));
    expect(calls).toEqual([['a', 'down']]);
    expect(screen.getByRole('button', { name: 'Good answer' })).toBeDisabled();
  });
});
