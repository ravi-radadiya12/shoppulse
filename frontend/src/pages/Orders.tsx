import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ordersResponseSchema, orderStatusSchema } from '@shoppulse/shared';
import { DataTable } from '../components/ui/DataTable';
import { ErrorNote, TableSkeleton } from '../components/ui/Skeleton';
import { Pagination } from '../components/ui/Pagination';
import { useAuth } from '../hooks/useAuth';
import { apiFetch } from '../lib/apiClient';
import { useUrlParams } from '../lib/useUrlParams';
import { OrderDrawer } from '../features/orders/OrderDrawer';
import { orderColumns } from '../features/orders/orderColumns';

const PAGE_SIZE = 20;
const field =
  'rounded-md border border-slate-300 bg-white px-2 py-1 text-sm focus-visible:outline-2 focus-visible:outline-sky-600';

export function Orders() {
  const { user } = useAuth();
  const role = user?.role ?? 'none';
  const { params, update } = useUrlParams();
  const status = params.get('status') ?? '';
  const from = params.get('from') ?? '';
  const to = params.get('to') ?? '';
  const city = params.get('city') ?? '';
  const q = params.get('q') ?? '';
  const page = Math.max(1, Number(params.get('page')) || 1);
  const selected = Number(params.get('order')) || undefined;

  // City and id search are applied on submit so we do not query on every keystroke.
  const [cityDraft, setCityDraft] = useState(city);
  const [qDraft, setQDraft] = useState(q);

  const { data, isPending, error } = useQuery({
    queryKey: ['orders', 'list', role, { status, from, to, city, q, page }],
    queryFn: () =>
      apiFetch('/api/orders', {
        query: { status, from, to, city, q, page, pageSize: PAGE_SIZE },
        schema: ordersResponseSchema,
      }),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    update({ city: cityDraft.trim(), q: qDraft.trim().replace(/^#/, '') });
  };

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Orders</h1>
      <form
        onSubmit={submit}
        aria-label="Order filters"
        className="flex flex-wrap items-end gap-3 rounded-lg border border-slate-200 bg-white p-3 text-sm"
      >
        <label className="flex flex-col gap-1">
          Status
          <select
            className={field}
            value={status}
            onChange={(e) => update({ status: e.target.value })}
          >
            <option value="">All</option>
            {orderStatusSchema.options.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          From
          <input
            type="date"
            className={field}
            value={from}
            onChange={(e) => update({ from: e.target.value })}
          />
        </label>
        <label className="flex flex-col gap-1">
          To
          <input
            type="date"
            className={field}
            value={to}
            onChange={(e) => update({ to: e.target.value })}
          />
        </label>
        <label className="flex flex-col gap-1">
          City
          <input
            className={field}
            value={cityDraft}
            onChange={(e) => setCityDraft(e.target.value)}
            placeholder="e.g. Pune"
          />
        </label>
        <label className="flex flex-col gap-1">
          Order id
          <input
            className={field}
            inputMode="numeric"
            value={qDraft}
            onChange={(e) => setQDraft(e.target.value)}
            placeholder="e.g. 1042"
          />
        </label>
        <button
          type="submit"
          className="rounded-md bg-sky-700 px-3 py-1.5 text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
        >
          Apply
        </button>
        <button
          type="button"
          className={field}
          onClick={() => {
            setCityDraft('');
            setQDraft('');
            update({ status: '', from: '', to: '', city: '', q: '' });
          }}
        >
          Clear
        </button>
      </form>

      {error ? (
        <ErrorNote message="Could not load orders." />
      ) : isPending ? (
        <TableSkeleton rows={8} />
      ) : (
        <>
          <DataTable
            caption="Orders"
            columns={orderColumns(role === 'admin')}
            rows={data.items}
            rowKey={(o) => o.id}
            onRowClick={(o) => update({ order: String(o.id) })}
            emptyMessage="No orders match these filters."
            maxHeightClass="max-h-[60vh]"
          />
          <Pagination
            page={data.page}
            pageSize={data.pageSize}
            totalCount={data.totalCount}
            onPageChange={(p) => update({ page: String(p) })}
          />
        </>
      )}
      {selected ? (
        <OrderDrawer orderId={selected} role={role} onClose={() => update({ order: '' })} />
      ) : null}
    </div>
  );
}
