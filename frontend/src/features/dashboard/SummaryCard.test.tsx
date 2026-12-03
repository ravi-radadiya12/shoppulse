import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SummaryCard } from './SummaryCard';

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const summary = (text: string, source: 'ai' | 'template' = 'ai') => ({
  text,
  figures: [],
  generatedAt: '2026-12-15T05:30:00.000Z',
  source,
});

function renderCard() {
  const queryClient = new QueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <SummaryCard role="admin" from="2026-11-16" to="2026-12-15" />
    </QueryClientProvider>,
  );
}

afterEach(() => vi.unstubAllGlobals());

describe('SummaryCard', () => {
  it('shows a skeleton, then the text as plain text with the AI-generated label', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          json(200, summary('Revenue was ₹19,00,183 <b>bold</b>.\nSuggested action: restock.')),
        ),
      ),
    );
    const { container } = renderCard();
    expect(screen.getByRole('status', { name: 'Generating summary' })).toBeInTheDocument();
    expect(await screen.findByText(/Revenue was ₹19,00,183/)).toBeInTheDocument();
    expect(screen.getByText('AI-generated')).toBeInTheDocument();
    expect(screen.getByText('Suggested action: restock.')).toHaveClass('font-medium');
    // Model text is never HTML.
    expect(container.querySelector('b')).toBeNull();
  });

  it('posts the dashboard range, and Refresh asks the server to bypass its cache', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(json(200, summary('First.')))
      .mockResolvedValueOnce(json(200, summary('Second.')));
    vi.stubGlobal('fetch', fetchMock);
    renderCard();
    await screen.findByText('First.');
    const first = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(first[0]).toBe('/api/ai/dashboard-summary');
    expect(JSON.parse(first[1].body as string)).toEqual({ from: '2026-11-16', to: '2026-12-15' });

    await userEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    expect(await screen.findByText('Second.')).toBeInTheDocument();
    const second = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(JSON.parse(second[1].body as string)).toMatchObject({ refresh: true });
  });

  it('labels a template fallback differently', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(json(200, summary('Fallback.', 'template')))),
    );
    renderCard();
    expect(await screen.findByText('Auto-generated')).toBeInTheDocument();
  });

  it('shows an error state and recovers on Refresh', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(json(502, { error: { code: 'ai_error', message: 'x' } }))
      .mockResolvedValueOnce(json(200, summary('Recovered.')));
    vi.stubGlobal('fetch', fetchMock);
    renderCard();
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not generate the summary');
    await userEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(() => expect(screen.getByText('Recovered.')).toBeInTheDocument());
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('explains a rate limit', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(json(429, { error: { code: 'rate_limited', message: 'slow' } }))),
    );
    renderCard();
    expect(await screen.findByRole('alert')).toHaveTextContent('Too many AI requests');
  });
});
