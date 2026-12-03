import { Navigate, Outlet, useLocation } from 'react-router';
import type { Role } from '@shoppulse/shared';
import { useAuth } from '../hooks/useAuth';

export const FORBIDDEN_NOTICE = 'That page is only available to admins.';

/** Redirects to /login when signed out; with `role`, redirects other roles home with a notice. */
export function RequireAuth({ role }: { role?: Role }) {
  const { user } = useAuth();
  const location = useLocation();

  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (role && user.role !== role) {
    return <Navigate to="/" replace state={{ notice: FORBIDDEN_NOTICE }} />;
  }
  return <Outlet />;
}
