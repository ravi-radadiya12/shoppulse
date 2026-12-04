import { NavLink } from 'react-router';
import { APP_NAME } from '@shoppulse/shared';
import { useAuth } from '../../hooks/useAuth';
import { navItemsFor } from './navItems';

const linkClass = ({ isActive }: { isActive: boolean }) =>
  [
    'rounded-md px-3 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600',
    isActive ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100',
  ].join(' ');

export function Sidebar({ open, onNavigate }: { open: boolean; onNavigate: () => void }) {
  const { user } = useAuth();
  if (!user) return null;

  return (
    <aside
      className={`${open ? 'block' : 'hidden'} w-full shrink-0 border-b border-slate-200 bg-white p-4 md:block md:w-56 md:overflow-y-auto md:border-r md:border-b-0`}
    >
      <div className="mb-1 text-lg font-semibold">{APP_NAME}</div>
      <div className="mb-4 text-xs text-slate-500">Lumen &amp; Loom</div>
      <nav aria-label="Main" className="flex flex-col gap-1">
        {navItemsFor(user.role).map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/'}
            className={linkClass}
            onClick={onNavigate}
          >
            {item.label}
          </NavLink>
        ))}
      </nav>
    </aside>
  );
}
