import type { ReactNode } from 'react';
import { formatCell, type ColumnType } from '../../lib/formatCell';

export interface Column<Row> {
  key: string;
  header: string;
  type?: ColumnType;
  /** Reads the raw value from the row. Defaults to `row[key]`. */
  value?: (row: Row) => string | number | null | undefined;
  /** Custom cell (badges, buttons). Skips the type formatting. */
  render?: (row: Row) => ReactNode;
}

const RIGHT_ALIGNED: ReadonlySet<ColumnType> = new Set(['number', 'currency', 'percent']);

interface DataTableProps<Row> {
  caption: string;
  columns: readonly Column<Row>[];
  rows: readonly Row[];
  rowKey: (row: Row, index: number) => string | number;
  onRowClick?: (row: Row) => void;
  emptyMessage?: string;
  /** Limits height and enables the sticky header's scroll area. */
  maxHeightClass?: string;
}

export function DataTable<Row>({
  caption,
  columns,
  rows,
  rowKey,
  onRowClick,
  emptyMessage = 'Nothing to show.',
  maxHeightClass = 'max-h-[32rem]',
}: DataTableProps<Row>) {
  if (rows.length === 0) {
    return <p className="py-8 text-center text-sm text-slate-600">{emptyMessage}</p>;
  }
  return (
    <div className={`relative overflow-auto rounded-md border border-slate-200 ${maxHeightClass}`}>
      <table className="w-full border-collapse text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead className="sticky top-0 z-10 bg-slate-100 text-left text-xs uppercase text-slate-600">
          <tr>
            {columns.map((col) => (
              <th
                key={col.key}
                scope="col"
                className={`whitespace-nowrap px-3 py-2 font-semibold ${RIGHT_ALIGNED.has(col.type ?? 'text') ? 'text-right' : ''}`}
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 bg-white">
          {rows.map((row, index) => (
            <tr
              key={rowKey(row, index)}
              className={onRowClick ? 'cursor-pointer hover:bg-slate-50' : undefined}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
            >
              {columns.map((col, i) => {
                const type = col.type ?? 'text';
                const align = RIGHT_ALIGNED.has(type) ? 'text-right tabular-nums' : '';
                const content = col.render
                  ? col.render(row)
                  : formatCell(
                      type,
                      col.value
                        ? col.value(row)
                        : ((row as Record<string, unknown>)[col.key] as string | number | null),
                    );
                const first = i === 0 && onRowClick;
                return (
                  <td key={col.key} className={`px-3 py-2 ${align}`}>
                    {first ? (
                      <button
                        type="button"
                        className="text-left font-medium text-sky-800 underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-sky-600"
                        onClick={(e) => {
                          e.stopPropagation();
                          onRowClick(row);
                        }}
                      >
                        {content}
                      </button>
                    ) : (
                      content
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
