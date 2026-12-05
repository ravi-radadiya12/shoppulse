import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '../hooks/useAuth';
import { saveSession } from '../lib/session';
import { Knowledge } from './Knowledge';

const user = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'admin@shoppulse.demo',
  name: 'Store Owner',
  role: 'admin' as const,
};

const json = (body: unknown): Response =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <Knowledge />
      </AuthProvider>
    </QueryClientProvider>,
  );
}

describe('Knowledge page', () => {
  beforeEach(() => saveSession({ token: 'tok-123', user }));
  afterEach(() => {
    vi.restoreAllMocks();
    sessionStorage.clear();
  });

  it('lists documents with access level and chunks as plain text', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      json({
        embeddingModel: 'voyage-3',
        items: [
          {
            name: 'return-policy',
            title: 'Return policy',
            accessLevel: 'public',
            chunks: [{ index: 0, section: 'Window', content: '<b>30 days</b> to return' }],
          },
        ],
      }),
    );
    renderPage();
    expect(await screen.findByText('Return policy')).toBeTruthy();
    expect(screen.getAllByText('public').length).toBeGreaterThan(1);
    expect(screen.getByText('<b>30 days</b> to return')).toBeTruthy();
  });

  it('shows the empty state when nothing is indexed', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(json({ items: [], embeddingModel: null }));
    renderPage();
    expect(await screen.findByText(/Nothing indexed yet/)).toBeTruthy();
  });
});
