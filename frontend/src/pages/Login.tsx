import { useState, type FormEvent } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { APP_NAME } from '@shoppulse/shared';
import { useAuth } from '../hooks/useAuth';
import { ApiError } from '../lib/apiClient';

// [FLOW 4] LOGIN + JWT + ROLE MASKING + REST DASHBOARD/ORDERS
// Summary: user signs in, backend issues a JWT, every later REST call carries it, services mask data by role.
// Files in order:
//   4.1  frontend/src/pages/Login.tsx (onSubmit)
//   4.2  frontend/src/hooks/useAuth.tsx (login)
//   4.3  frontend/src/lib/apiClient.ts (apiFetch)
//   4.4  frontend/vite.config.ts (proxy)
//   4.5  backend/src/server.ts + app.ts (createApp middleware order)
//   4.6  backend/src/auth/routes.ts (POST /auth/login)
//   4.7  useAuth.tsx -> frontend/src/lib/session.ts (saveSession)
//   4.8  frontend/src/components/RequireAuth.tsx + App.tsx (route gating)
//   4.9  frontend/src/pages/Dashboard.tsx (useQuery)
//   4.10 backend/src/routes/index.ts (requireAuth) -> routes/dashboard.ts -> services/salesService.ts -> db/pool.ts
//   4.11 Orders branch: routes/orders.ts -> services/orderService.ts (masking) + services/common.ts
//   4.12 Admin-only routes, 4.13 error path, 4.14 401 path
//   Shared contracts: shared/src/auth.ts, api/common.ts, api/dashboard.ts, api/orders.ts
export function Login() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? '/';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to="/" replace />;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      // [FLOW 4.1] form submit: hands {email, password} to the auth context -> hooks/useAuth.tsx:login (FLOW 4.2)
      await login({ email, password });
      // [FLOW 4.1.1] login resolved (session saved, user set): go back to the page that bounced us here, default '/' -> App.tsx routes (FLOW 4.8)
      void navigate(from, { replace: true });
    } catch (err) {
      // [FLOW 4.1.2] failure: ApiError 401 (bad credentials) shows a generic message so we never reveal which field was wrong; built in FLOW 4.3.3
      setError(
        err instanceof ApiError && err.status === 401
          ? 'Incorrect email or password.'
          : err instanceof ApiError
            ? err.message
            : 'Something went wrong. Please try again.',
      );
    } finally {
      setBusy(false);
    }
  }

  const inputClass =
    'mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-sky-600';

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
      <form
        onSubmit={(e) => void onSubmit(e)}
        aria-labelledby="login-title"
        className="w-full max-w-sm rounded-lg border border-slate-200 bg-white p-6"
      >
        <h1 id="login-title" className="text-xl font-semibold">
          Sign in to {APP_NAME}
        </h1>
        <label className="mt-4 block text-sm font-medium">
          Email
          <input
            type="email"
            autoComplete="username"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? 'login-error' : undefined}
            className={inputClass}
          />
        </label>
        <label className="mt-3 block text-sm font-medium">
          Password
          <input
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? 'login-error' : undefined}
            className={inputClass}
          />
        </label>
        {error ? (
          <p id="login-error" role="alert" className="mt-3 text-sm text-red-700">
            {error}
          </p>
        ) : null}
        <button
          type="submit"
          disabled={busy}
          className="mt-5 w-full rounded-md bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
        >
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </main>
  );
}
