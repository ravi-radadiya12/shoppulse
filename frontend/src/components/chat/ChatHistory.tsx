import type { StoredChat } from '../../lib/chatHistory';

function ago(ts: number): string {
  const mins = Math.round((Date.now() - ts) / 60_000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  return new Date(ts).toLocaleDateString();
}

/** The saved chats of this tab. Opening one shows it read-only. */
export function ChatHistory({
  chats,
  activeId,
  busy,
  onOpen,
  onDelete,
  onNewChat,
}: {
  chats: StoredChat[];
  activeId: string;
  /** An answer is streaming: switching chats is disabled until it ends. */
  busy: boolean;
  onOpen: (id: string) => void;
  onDelete: (id: string) => void;
  onNewChat: () => void;
}) {
  return (
    <section aria-label="Chat history" className="flex min-h-0 flex-1 flex-col bg-slate-50">
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
        <h3 className="text-sm font-semibold">Previous chats</h3>
        <button
          type="button"
          onClick={onNewChat}
          className="rounded-md bg-sky-800 px-3 py-1.5 text-sm font-medium text-white hover:bg-sky-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
        >
          + New chat
        </button>
      </div>
      {chats.length === 0 ? (
        <p className="p-4 text-sm text-slate-600">
          No saved chats yet. Ask a question and it will show up here. Chats are kept in this
          browser tab only.
        </p>
      ) : (
        <ul className="flex-1 space-y-1 overflow-y-auto p-2">
          {chats.map((chat) => {
            const active = chat.id === activeId;
            const answers = chat.messages.filter((m) => m.role === 'user').length;
            return (
              <li
                key={chat.id}
                className={`group flex items-stretch rounded-lg border ${active ? 'border-sky-300 bg-sky-50' : 'border-transparent bg-white hover:border-slate-200'}`}
              >
                <button
                  type="button"
                  disabled={busy && !active}
                  aria-current={active ? 'true' : undefined}
                  onClick={() => onOpen(chat.id)}
                  className="min-w-0 flex-1 rounded-lg px-3 py-2 text-left focus-visible:outline-2 focus-visible:outline-sky-600 disabled:opacity-50"
                >
                  <span className="block truncate text-sm font-medium">{chat.title}</span>
                  <span className="block text-xs text-slate-600">
                    {ago(chat.updatedAt)} · {answers} {answers === 1 ? 'question' : 'questions'}
                  </span>
                </button>
                <button
                  type="button"
                  aria-label={`Delete chat: ${chat.title}`}
                  disabled={busy && active}
                  onClick={() => onDelete(chat.id)}
                  className="px-3 text-slate-500 hover:text-red-700 focus-visible:outline-2 focus-visible:outline-red-700 disabled:opacity-50"
                >
                  ✕
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
