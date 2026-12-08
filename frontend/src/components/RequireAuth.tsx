import { Navigate, Outlet, useLocation } from 'react-router';
import type { Role } from '@shoppulse/shared';
import { useAuth } from '../hooks/useAuth';

export const FORBIDDEN_NOTICE = 'That page is only available to admins.';

/** Redirects to /login when signed out; with `role`, redirects other roles home with a notice. */
export function RequireAuth({ role }: { role?: Role }) {
  const { user } = useAuth();
  const location = useLocation();

  // [FLOW 4.8.1] route guard, used by App.tsx (4.8): no user -> /login, remembering the page in state.from so Login.tsx (4.1.1) returns here; also the landing of the 401 path (FLOW 4.14)
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  // [FLOW 4.8.2] role gate (UX only, the backend enforces it for real: FLOW 4.12): wrong role -> home with a notice
  if (role && user.role !== role) {
    return <Navigate to="/" replace state={{ notice: FORBIDDEN_NOTICE }} />;
  }
  return <Outlet />;
}
