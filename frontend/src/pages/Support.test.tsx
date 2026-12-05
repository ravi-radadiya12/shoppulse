import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '../hooks/useAuth';
import { saveSession } from '../lib/session';
import { navItemsFor } from '../components/layout/navItems';
import { Support } from './Support';

const user = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'admin@shoppulse.demo',
  name: 'Store Owner',
  role: 'admin' as const,
};

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <Support />
      </AuthProvider>
    </QueryClientProvider>,
  );
}

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('Support page', () => {
  beforeEach(() => saveSession({ token: 'tok-123', user }));
  afterEach(() => {
    vi.restoreAllMocks();
    sessionStorage.clear();
  });

  it('is in the admin menu only', () => {
    expect(navItemsFor('admin').map((i) => i.to)).toContain('/support');
    expect(navItemsFor('analyst').map((i) => i.to)).not.toContain('/support');
  });

  it('keeps Draft disabled until there is a message, then shows the draft and source chips', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      json(200, {
        draft: 'Hello, sale items can be exchanged. Lumen & Loom Support',
        sources: [{ document: 'return-policy', section: 'Sale items' }],
      }),
    );
    renderPage();
    const button = screen.getByRole<HTMLButtonElement>('button', { name: 'Draft reply' });
    expect(button.disabled).toBe(true);
    await userEvent.type(screen.getByLabelText('Customer message'), 'Refund for a sale kurta?');
    expect(button.disabled).toBe(false);
    await userEvent.click(button);

    expect(await screen.findByTestId('support-draft')).toBeTruthy();
    expect(screen.getByLabelText<HTMLTextAreaElement>('Draft text').value).toContain('sale items');
    expect(screen.getByTestId('support-sources').textContent).toContain('return-policy');
    const call = fetchMock.mock.calls[0];
    const init = call?.[1];
    expect(call?.[0]).toBe('/api/ai/support-reply');
    expect(JSON.parse(typeof init?.body === 'string' ? init.body : '')).toEqual({
      customerMessage: 'Refund for a sale kurta?',
    });
  });

  it('copies the (edited) draft to the clipboard', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(200, { draft: 'Draft one', sources: [] }));
    renderPage();
    await userEvent.type(screen.getByLabelText('Customer message'), 'hello');
    await userEvent.click(screen.getByRole('button', { name: 'Draft reply' }));
    await screen.findByTestId('support-draft');
    expect(screen.getByText(/No policy sources were found/)).toBeTruthy();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    await userEvent.type(screen.getByLabelText('Draft text'), '!');
    await userEvent.click(screen.getByRole('button', { name: 'Copy' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('Draft one!'));
  });

  it('shows an error message when the request fails', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      json(502, { error: { code: 'ai_error', message: 'x' } }),
    );
    renderPage();
    await userEvent.type(screen.getByLabelText('Customer message'), 'hello');
    await userEvent.click(screen.getByRole('button', { name: 'Draft reply' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/Could not draft/);
  });

  it('lists generated drafts in a table that survives a remount, and can reopen or delete one', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      json(200, {
        draft: 'Saved draft text',
        sources: [{ document: 'return-policy', section: 'A' }],
      }),
    );
    const first = renderPage();
    expect(screen.getByText(/No drafts yet/)).toBeTruthy();
    await userEvent.type(screen.getByLabelText('Customer message'), 'Where is my order?');
    await userEvent.click(screen.getByRole('button', { name: 'Draft reply' }));
    await screen.findByTestId('support-draft');
    const table = screen.getByRole('table', { name: 'Past support reply drafts' });
    expect(table.textContent).toContain('Where is my order?');
    expect(table.textContent).toContain('Saved draft text');

    first.unmount();
    renderPage();
    expect(screen.queryByTestId('support-draft')).toBeNull();
    expect(screen.getByRole('table', { name: 'Past support reply drafts' })).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'View' }));
    expect(screen.getByLabelText<HTMLTextAreaElement>('Draft text').value).toBe('Saved draft text');
    expect(screen.getByLabelText<HTMLTextAreaElement>('Customer message').value).toBe(
      'Where is my order?',
    );
    await userEvent.click(screen.getByRole('button', { name: /Delete draft/ }));
    expect(screen.getByText(/No drafts yet/)).toBeTruthy();
  });
});
