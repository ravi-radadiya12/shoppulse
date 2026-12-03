import { toolLabel } from '@shoppulse/shared';
import type { TraceStep } from '../../hooks/chatReducer';

export function TracePanel({ steps, totalCostUsd }: { steps: TraceStep[]; totalCostUsd: number }) {
  const running = steps.reduce((sum, s) => sum + (s.costUsd ?? 0), 0);
  const cost = Math.max(running, totalCostUsd);
  return (
    <section
      aria-label="Agent trace"
      data-testid="trace-panel"
      className="max-h-56 overflow-y-auto border-t border-slate-200 bg-slate-50 p-3 text-xs"
    >
      <div className="mb-2 flex justify-between font-semibold">
        <span>Agent trace</span>
        <span>Est. cost ${cost.toFixed(4)}</span>
      </div>
      {steps.length === 0 ? (
        <p className="text-slate-600">Steps appear here while the assistant works.</p>
      ) : (
        <ol className="space-y-2">
          {steps.map((s, i) => (
            <li
              key={`${s.step}-${i}`}
              data-testid="trace-step"
              className="rounded border border-slate-200 bg-white p-2"
            >
              <p className="font-medium">
                Step {s.step} · {s.model}
              </p>
              <p className="text-slate-600">
                {s.inputTokens} in / {s.outputTokens} out tokens · {Math.round(s.durationMs)} ms
                {s.costUsd !== undefined ? ` · $${s.costUsd.toFixed(5)}` : ''}
              </p>
              {s.tools.length > 0 ? (
                <ul className="mt-1 space-y-0.5">
                  {s.tools.map((t, j) => (
                    <li key={j}>
                      <span className="font-mono">{t.name}</span>{' '}
                      <span className="text-slate-500">({toolLabel(t.name)})</span>
                      {t.args ? (
                        <span className="block break-words font-mono text-slate-600">{t.args}</span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1 text-slate-500">Final answer</p>
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
