import { toolLabel } from '@shoppulse/shared';
import type { ToolCall } from '../../hooks/chatReducer';

export function ToolStatus({ call }: { call: ToolCall }) {
  const label = toolLabel(call.name);
  const seconds = call.durationMs !== undefined ? `${(call.durationMs / 1000).toFixed(1)}s` : '';
  const tone =
    call.status === 'error'
      ? 'border-red-200 bg-red-50 text-red-800'
      : call.status === 'ok'
        ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
        : 'border-slate-200 bg-slate-50 text-slate-700';
  return (
    <li
      data-testid="tool-chip"
      data-status={call.status}
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs ${tone}`}
    >
      {call.status === 'running' ? (
        <span
          aria-hidden="true"
          className="inline-block size-3 animate-spin rounded-full border-2 border-slate-400 border-t-transparent"
        />
      ) : (
        <span aria-hidden="true">{call.status === 'ok' ? '✓' : '⚠'}</span>
      )}
      <span>{label}</span>
      {seconds ? <span className="text-slate-500">{seconds}</span> : null}
      <span className="sr-only">
        {call.status === 'running' ? 'in progress' : call.status === 'ok' ? 'done' : 'failed'}
      </span>
    </li>
  );
}
