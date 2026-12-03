/** Placeholder: the real chat UI arrives in S11. Docked at 420px on desktop, full screen on mobile. */
export function ChatPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;
  return (
    <aside
      aria-label="Chat assistant"
      className="fixed inset-0 z-30 flex flex-col bg-white md:static md:inset-auto md:w-[420px] md:shrink-0 md:border-l md:border-slate-200"
    >
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
        <h2 className="text-base font-semibold">Assistant</h2>
        <button
          type="button"
          onClick={onClose}
          className="rounded-md px-2 py-1 text-sm hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-sky-600"
        >
          Close
        </button>
      </div>
      <p className="p-4 text-sm text-slate-600">The chat assistant is coming soon.</p>
    </aside>
  );
}
