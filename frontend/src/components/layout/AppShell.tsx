import { useState } from 'react';
import { Outlet, useLocation } from 'react-router';
import { ChatPanel } from '../ChatPanel';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';

interface LocationState {
  notice?: string;
}

/**
 * Fixed-height app shell: the window never scrolls. The main area and the chat
 * panel each scroll on their own, so a long chat cannot stretch the page. `main` is
 * `relative` so absolutely positioned children (e.g. sr-only table captions) stay
 * clipped inside it instead of extending the document.
 */
export function AppShell() {
  const [chatOpen, setChatOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();
  const notice = (location.state as LocationState | null)?.notice;

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-slate-50 text-slate-900 md:flex-row">
      <div id="main-nav" className="shrink-0 md:flex">
        <Sidebar open={menuOpen} onNavigate={() => setMenuOpen(false)} />
      </div>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <TopBar
          chatOpen={chatOpen}
          onToggleChat={() => setChatOpen((v) => !v)}
          menuOpen={menuOpen}
          onToggleMenu={() => setMenuOpen((v) => !v)}
        />
        <div className="flex min-h-0 flex-1">
          <main className="relative min-w-0 flex-1 overflow-y-auto p-4 md:p-6">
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
