import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import type { UserContext } from '@shoppulse/shared';
import { App } from './App';
import { AuthProvider } from './hooks/useAuth';
import { saveSession } from './lib/session';

const admin: UserContext = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'admin@shoppulse.demo',
  name: 'Store Owner',
  role: 'admin',
};
const analyst: UserContext = {
  ...admin,
  id: '22222222-2222-4222-8222-222222222222',
  name: 'Store Analyst',
  role: 'analyst',
  email: 'analyst@shoppulse.demo',
};

function renderApp(path: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <AuthProvider>
          <App />
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

afterEach(() => vi.unstubAllGlobals());

describe('login', () => {
  it('shows an error on 401', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          jsonResponse(401, { error: { code: 'unauthorized', message: 'Invalid credentials' } }),
        ),
      ),
    );
    renderApp('/login');
    await userEvent.type(screen.getByLabelText('Email'), 'admin@shoppulse.demo');
    await userEvent.type(screen.getByLabelText('Password'), 'wrong');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Incorrect email or password.');
    expect(sessionStorage.getItem('shoppulse.token')).toBeNull();
  });

  it('stores the session and opens the dashboard on success', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(jsonResponse(200, { token: 'tok', user: admin }))),
    );
    renderApp('/login');
    await userEvent.type(screen.getByLabelText('Email'), 'admin@shoppulse.demo');
    await userEvent.type(screen.getByLabelText('Password'), 'secret');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
    expect(sessionStorage.getItem('shoppulse.token')).toBe('tok');
  });
});

describe('routing', () => {
  // Pages fetch their data; a request that never settles keeps these tests about routing only.
  beforeEach(() =>
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise(() => {})),
    ),
  );

  it('redirects to /login when logged out', () => {
    renderApp('/orders');
    expect(screen.getByRole('heading', { name: /Sign in to ShopPulse/ })).toBeInTheDocument();
  });

  it('shows the Customers link to admins', () => {
    saveSession({ token: 't', user: admin });
    renderApp('/');
    expect(screen.getByRole('link', { name: 'Customers' })).toBeInTheDocument();
  });

  it('hides the Customers link from analysts', () => {
    saveSession({ token: 't', user: analyst });
    renderApp('/');
    expect(screen.getByRole('link', { name: 'Orders' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Customers' })).not.toBeInTheDocument();
  });

  it('sends an analyst away from /customers with a notice', async () => {
    saveSession({ token: 't', user: analyst });
    renderApp('/customers');
    await waitFor(() => expect(screen.getByText(/only available to admins/)).toBeInTheDocument());
    expect(screen.getByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
  });

  it('toggles the chat panel from the top bar', async () => {
    saveSession({ token: 't', user: admin });
    renderApp('/');
    await userEvent.click(screen.getByRole('button', { name: 'Chat' }));
    expect(screen.getByRole('complementary', { name: 'Chat assistant' })).toBeInTheDocument();
  });
});
