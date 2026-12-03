import { useAuth } from '../../hooks/useAuth';

interface TopBarProps {
  chatOpen: boolean;
  onToggleChat: () => void;
  menuOpen: boolean;
  onToggleMenu: () => void;
}

const buttonClass =
  'rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-800 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600';

export function TopBar({ chatOpen, onToggleChat, menuOpen, onToggleMenu }: TopBarProps) {
  const { user, logout } = useAuth();
  if (!user) return null;

  return (
    <header className="flex items-center gap-3 border-b border-slate-200 bg-white px-4 py-2">
      <button
        type="button"
        className={`${buttonClass} md:hidden`}
        aria-expanded={menuOpen}
        aria-controls="main-nav"
        onClick={onToggleMenu}
      >
        Menu
      </button>
      <div className="ml-auto flex items-center gap-3">
        <span className="text-sm font-medium">{user.name}</span>
        <span className="rounded-full bg-slate-900 px-2 py-0.5 text-xs font-medium text-white capitalize">
          {user.role}
        </span>
        <button
          type="button"
          className={buttonClass}
          aria-pressed={chatOpen}
          onClick={onToggleChat}
        >
          Chat
        </button>
        <button type="button" className={buttonClass} onClick={logout}>
          Log out
        </button>
      </div>
    </header>
  );
}
