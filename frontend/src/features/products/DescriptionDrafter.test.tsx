import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '../../hooks/useAuth';
import { saveSession } from '../../lib/session';
import { DescriptionDrafter } from './DescriptionDrafter';

const user = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'admin@shoppulse.demo',
  name: 'Store Owner',
  role: 'admin' as const,
};
const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function renderIt() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <DescriptionDrafter productId={7} />
      </AuthProvider>
    </QueryClientProvider>,
  );
}

describe('DescriptionDrafter', () => {
  beforeEach(() => saveSession({ token: 'tok-123', user }));
  afterEach(() => {
    vi.restoreAllMocks();
    sessionStorage.clear();
  });

  it('shows two drafts with Copy buttons and the "not saved" note', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(json(200, { drafts: ['First draft', 'Second draft'] }));
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    renderIt();
    await userEvent.click(screen.getByRole('button', { name: 'Draft descriptions' }));

    expect(await screen.findByText('First draft')).toBeTruthy();
    expect(screen.getByText('Second draft')).toBeTruthy();
    expect(screen.getByText('Drafts are not saved.')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /Copy draft/ })).toHaveLength(2);
    await userEvent.click(screen.getByRole('button', { name: 'Copy draft 2' }));
    expect(writeText).toHaveBeenCalledWith('Second draft');

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('/api/ai/product-descriptions');
    expect(JSON.parse(init.body as string)).toEqual({ productId: 7 });
  });

  it('shows an error message when the request fails', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      json(502, { error: { code: 'ai_error', message: 'x' } }),
    );
    renderIt();
    await userEvent.click(screen.getByRole('button', { name: 'Draft descriptions' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/Could not draft/);
  });
});
