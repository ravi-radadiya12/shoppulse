import type { TableArtifact as TableArtifactData } from '@shoppulse/shared';
import { DataTable, type Column } from '../ui/DataTable';

type Row = TableArtifactData['rows'][number];

export function TableArtifact({ artifact }: { artifact: TableArtifactData }) {
  const columns: Column<Row>[] = artifact.columns.map((c) => ({
    key: c.key,
    header: c.label,
    type: c.type,
    value: (row) => {
      const v = row[c.key];
      return typeof v === 'boolean' ? String(v) : v;
    },
  }));
  const cut = artifact.totalRows !== undefined && artifact.totalRows > artifact.rows.length;
  return (
    <section
      data-testid="table-artifact"
      className="rounded-lg border border-slate-200 bg-white p-3"
    >
      <h3 className="mb-2 text-sm font-semibold">{artifact.title}</h3>
      <DataTable
        caption={artifact.title}
        columns={columns}
        rows={artifact.rows}
        rowKey={(row, index) => `${index}:${JSON.stringify(row)}`}
        maxHeightClass="max-h-72"
      />
      {cut ? (
        <p className="mt-2 text-xs text-slate-600">
          Showing {artifact.rows.length} of {artifact.totalRows} rows
        </p>
      ) : null}
    </section>
  );
}
