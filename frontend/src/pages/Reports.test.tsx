import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '../hooks/useAuth';
import { saveSession } from '../lib/session';
import { Reports } from './Reports';

const user = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'admin@shoppulse.demo',
  name: 'Store Owner',
  role: 'admin' as const,
};
const report = {
  id: '33333333-3333-4333-8333-333333333333',
  reportType: 'sales_summary' as const,
  filename: 'sales-summary-2026-11-01-to-2026-11-30.pdf',
  createdAt: '2026-12-03T10:00:00.000Z',
  expiresAt: '2026-12-04T10:00:00.000Z',
  expired: false,
  downloadUrl: '/api/reports/33333333-3333-4333-8333-333333333333/download',
};

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <Reports />
      </AuthProvider>
    </QueryClientProvider>,
  );
}

const urlOf = (input: RequestInfo | URL): string =>
  typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('Reports page', () => {
  beforeEach(() => {
    saveSession({ token: 'tok-123', user });
    URL.createObjectURL = () => 'blob:x';
    URL.revokeObjectURL = () => undefined;
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    sessionStorage.clear();
  });

  it('shows the empty state when there are no reports', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(200, { items: [] }));
    renderPage();
    expect(await screen.findByText(/No reports yet/)).toBeTruthy();
  });

  it('lists reports with expiry and downloads with the Bearer token', async () => {
    const requests: { url: string; init?: RequestInit }[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = urlOf(input);
      requests.push({ url, ...(init ? { init } : {}) });
      if (url.includes('/download')) {
        return Promise.resolve(new Response(new Blob(['%PDF-1.4']), { status: 200 }));
      }
      return Promise.resolve(json(200, { items: [report] }));
    });
    renderPage();
    expect(await screen.findByText(report.filename)).toBeTruthy();
    expect(screen.getByText('sales summary')).toBeTruthy();

    await userEvent.click(screen.getByRole('button', { name: 'Download PDF' }));
    await waitFor(() => expect(requests.some((r) => r.url.includes('/download'))).toBe(true));
    const call = requests.find((r) => r.url.includes('/download'));
    expect((call?.init?.headers as Record<string, string>).Authorization).toBe('Bearer tok-123');
  });

  it('shows an error when the download fails (for example an expired report)', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) =>
      Promise.resolve(
        urlOf(input).includes('/download')
          ? json(404, { error: { code: 'not_found', message: 'Report not found.' } })
          : json(200, { items: [report] }),
      ),
    );
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Download PDF' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/Download failed/);
  });
});
