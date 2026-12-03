import { useState, type ReactNode } from 'react';

interface ChartCardProps {
  title: string;
  empty?: boolean;
  emptyMessage?: string;
  /** Accessible table version of the chart; shown when the user picks "View as table". */
  table?: ReactNode;
  children: ReactNode;
}

export function ChartCard({
  title,
  empty = false,
  emptyMessage = 'No data for this period.',
  table,
  children,
}: ChartCardProps) {
  const [showTable, setShowTable] = useState(false);

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">{title}</h2>
        {table && !empty ? (
          <button
            type="button"
            aria-pressed={showTable}
            onClick={() => setShowTable((v) => !v)}
            className="rounded-md px-2 py-1 text-xs font-medium text-sky-800 underline hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-sky-600"
          >
            {showTable ? 'View as chart' : 'View as table'}
          </button>
        ) : null}
      </div>
      {empty ? (
        <p className="py-8 text-center text-sm text-slate-600">{emptyMessage}</p>
      ) : showTable && table ? (
        table
      ) : (
        children
      )}
    </section>
  );
}
