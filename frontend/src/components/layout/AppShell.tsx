import { useState } from 'react';
import { Outlet, useLocation } from 'react-router';
import { ChatPanel } from '../ChatPanel';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';

interface LocationState {
  notice?: string;
}

export function AppShell() {
  const [chatOpen, setChatOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();
  const notice = (location.state as LocationState | null)?.notice;

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900 md:flex-row">
      <div id="main-nav">
        <Sidebar open={menuOpen} onNavigate={() => setMenuOpen(false)} />
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar
          chatOpen={chatOpen}
          onToggleChat={() => setChatOpen((v) => !v)}
          menuOpen={menuOpen}
          onToggleMenu={() => setMenuOpen((v) => !v)}
        />
        <div className="flex min-h-0 flex-1">
          <main className="min-w-0 flex-1 p-4 md:p-6">
            {notice ? (
              <p
                role="status"
                className="mb-4 rounded-md bg-amber-100 px-3 py-2 text-sm text-amber-900"
              >
                {notice}
              </p>
            ) : null}
            <Outlet />
          </main>
          <ChatPanel open={chatOpen} onClose={() => setChatOpen(false)} />
        </div>
      </div>
    </div>
  );
}
