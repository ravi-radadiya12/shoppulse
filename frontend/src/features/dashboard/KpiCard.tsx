import type { ReactNode } from 'react';
import { formatPercent } from '../../lib/format';
import { Skeleton } from '../../components/ui/Skeleton';

interface KpiCardProps {
  label: string;
  value?: string;
  /** Fractional change vs the previous period; null when there is no basis. */
  changePct?: number | null;
  /** True when a rise is bad news (return rate). */
  inverse?: boolean;
  loading?: boolean;
  footer?: ReactNode;
}

export function KpiCard({
  label,
  value,
  changePct,
  inverse = false,
  loading,
  footer,
}: KpiCardProps) {
  const dir = changePct === null || changePct === undefined ? 0 : Math.sign(changePct);
  const good = inverse ? dir < 0 : dir > 0;
  const tone = dir === 0 ? 'text-slate-600' : good ? 'text-emerald-700' : 'text-red-700';
  const arrow = dir > 0 ? '▲' : dir < 0 ? '▼' : '–';
  return (
    <section
      aria-label={label}
      data-testid="kpi-card"
      className="rounded-lg border border-slate-200 bg-white p-4"
    >
      <h2 className="text-xs font-medium uppercase text-slate-600">{label}</h2>
      {loading ? (
        <div className="mt-2 space-y-2">
          <Skeleton className="h-7 w-28" />
          <Skeleton className="h-4 w-20" />
        </div>
      ) : (
        <>
          <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
          <p className={`mt-1 text-sm ${tone}`}>
            {changePct === null || changePct === undefined ? (
              'No previous data'
            ) : (
              <>
                <span aria-hidden="true">{arrow} </span>
                {formatPercent(Math.abs(changePct))} {dir < 0 ? 'down' : dir > 0 ? 'up' : 'flat'} vs
                previous period
              </>
            )}
          </p>
          {footer}
        </>
      )}
    </section>
  );
}
