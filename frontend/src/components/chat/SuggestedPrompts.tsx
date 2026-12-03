import { SUGGESTED_PROMPTS } from '../../lib/suggestedPrompts';

export function SuggestedPrompts({ onPick }: { onPick: (prompt: string) => void }) {
  return (
    <div className="p-4">
      <p className="mb-3 text-sm text-slate-600">Ask about sales, stock, returns or policies:</p>
      <ul className="space-y-2">
        {SUGGESTED_PROMPTS.map((prompt) => (
          <li key={prompt}>
            <button
              type="button"
              data-testid="suggested-prompt"
              onClick={() => onPick(prompt)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-left text-sm hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-sky-600"
            >
              {prompt}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
