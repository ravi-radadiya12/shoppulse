import {
  errorExplanation,
  explainStep,
  parseArgs,
  summarizeRun,
  toolDescription,
  toolLabel,
} from '@shoppulse/shared';
import type { TraceStep } from '../../hooks/chatReducer';

const TIP_TOKENS =
  'Tokens are small chunks of text the model reads (in) and writes (out). They drive the cost.';
const TIP_COST = 'Estimated from token counts and the model price list. Not a bill.';
const TIP_MODEL = 'The AI model that handled this step.';

// [FLOW 1.12.6] Trace panel: renders state.trace, one TraceStep per `trace` SSE event emitted by
// [FLOW 1.12.6]   loop.ts recordStep (FLOW 1.7.3.3): model, tokens in/out, duration, tools called
// [FLOW 1.12.6]   with args and ok/error, and cost. Wording helpers live in shared/src/chat/
// [FLOW 1.12.6]   traceExplain.ts. Cost totals come from agent/pricing.ts on the backend.
export function TracePanel({ steps, totalCostUsd }: { steps: TraceStep[]; totalCostUsd: number }) {
  const running = steps.reduce((sum, s) => sum + (s.costUsd ?? 0), 0);
  const cost = Math.max(running, totalCostUsd);
  return (
    <section
      aria-label="Agent trace"
      data-testid="trace-panel"
      className="max-h-72 overflow-y-auto border-t border-slate-200 bg-slate-50 p-3 text-xs"
    >
      <div className="mb-1 flex justify-between font-semibold">
        <span>Agent trace</span>
        <span title={TIP_COST}>Est. cost ${cost.toFixed(4)}</span>
      </div>
      {steps.length === 0 ? (
        <p className="text-slate-600">Steps appear here while the assistant works.</p>
      ) : (
        <>
          <p data-testid="trace-summary" className="mb-1 text-slate-700">
            {summarizeRun(steps, cost)}
          </p>
          <details className="mb-2 text-slate-600">
            <summary className="cursor-pointer">How to read this</summary>
            <p className="mt-1">
              The assistant works in a loop: it decides what it needs, calls a tool to fetch it,
              reads the result, and repeats until it can answer. Each loop is one step.
            </p>
          </details>
          <ol className="space-y-2">
            {steps.map((s, i) => (
              <li
                key={`${s.step}-${i}`}
                data-testid="trace-step"
                className="rounded border border-slate-200 bg-white p-2"
              >
                <p className="font-medium">
                  Step {s.step} · <span title={TIP_MODEL}>{s.model}</span>
                </p>
                <p data-testid="trace-why" className="text-slate-700">
                  {explainStep(s, i === steps.length - 1)}
                </p>
                <p className="text-slate-600">
                  <span title={TIP_TOKENS}>
                    {s.inputTokens} in / {s.outputTokens} out tokens
                  </span>{' '}
                  · {Math.round(s.durationMs)} ms
                  {s.costUsd !== undefined ? (
                    <span title={TIP_COST}>{` · $${s.costUsd.toFixed(5)}`}</span>
                  ) : null}
                </p>
                {s.tools.length > 0 ? (
                  <ul className="mt-1 space-y-1">
                    {s.tools.map((t, j) => {
                      const args = parseArgs(t.args);
                      return (
                        <li key={j}>
                          <span
                            role="img"
                            aria-label={t.ok ? 'succeeded' : 'failed'}
                            className={t.ok ? 'text-emerald-600' : 'text-red-600'}
                          >
                            {t.ok ? '✓' : '✗'}
                          </span>{' '}
                          <span className="font-mono">{t.name}</span>{' '}
                          <span className="text-slate-500">
                            ({toolLabel(t.name)}
                            {t.ms > 0 ? ` · ${Math.round(t.ms)} ms` : ''})
                          </span>
                          <span className="block text-slate-500">{toolDescription(t.name)}</span>
                          {args.length > 0 ? (
                            <span className="mt-0.5 flex flex-wrap gap-1">
                              {args.map((a) => (
                                <span
                                  key={a.key}
                                  className="break-words rounded bg-slate-100 px-1 font-mono text-slate-700"
                                >
                                  {a.key}: {a.value}
                                </span>
                              ))}
                            </span>
                          ) : null}
                          {!t.ok ? (
                            <span className="block text-red-700">
                              {errorExplanation(t.errorCode)}
                            </span>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                ) : null}
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  );
}
