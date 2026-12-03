import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { productsResponseSchema, type Product } from '@shoppulse/shared';
import { DataTable, type Column } from '../components/ui/DataTable';
import { ErrorNote, TableSkeleton } from '../components/ui/Skeleton';
import { Pagination } from '../components/ui/Pagination';
import { useAuth } from '../hooks/useAuth';
import { apiFetch } from '../lib/apiClient';
import { useUrlParams } from '../lib/useUrlParams';
import { ProductDrawer } from '../features/products/ProductDrawer';
import { StockBadge } from '../features/products/StockBadge';

const PAGE_SIZE = 20;
const field =
  'rounded-md border border-slate-300 bg-white px-2 py-1 text-sm focus-visible:outline-2 focus-visible:outline-sky-600';

const columns: Column<Product>[] = [
  { key: 'name', header: 'Product' },
  { key: 'category', header: 'Category' },
  { key: 'priceInr', header: 'Price', type: 'currency' },
  { key: 'stockQty', header: 'Stock', type: 'number' },
  { key: 'stock', header: 'Level', render: (p) => <StockBadge product={p} /> },
  { key: 'unitsSold30d', header: 'Sold (30d)', type: 'number' },
];

export function Products() {
  const { user } = useAuth();
  const role = user?.role ?? 'none';
  const { params, update } = useUrlParams();
  const category = params.get('category') ?? '';
  const lowStock = params.get('lowStock') === 'true';
  const q = params.get('q') ?? '';
  const page = Math.max(1, Number(params.get('page')) || 1);
  const selected = Number(params.get('product')) || undefined;
  const [qDraft, setQDraft] = useState(q);

  const { data, isPending, error } = useQuery({
    queryKey: ['products', 'list', role, { category, lowStock, q, page }],
    queryFn: () =>
      apiFetch('/api/products', {
        query: { category, lowStock: lowStock || undefined, q, page, pageSize: PAGE_SIZE },
        schema: productsResponseSchema,
      }),
  });

  // Category options come from the catalog itself (an unfiltered first page is not enough, so the
  // list is built from a large unfiltered page once and cached).
  const categories = useQuery({
    queryKey: ['products', 'categories', role],
    queryFn: async () => {
      const res = await apiFetch('/api/products', {
        query: { pageSize: 100 },
        schema: productsResponseSchema,
      });
      return [...new Set(res.items.map((p) => p.category))].sort();
    },
    staleTime: Infinity,
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    update({ q: qDraft.trim() });
  };

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Products</h1>
      <form
        onSubmit={submit}
        aria-label="Product filters"
        className="flex flex-wrap items-end gap-3 rounded-lg border border-slate-200 bg-white p-3 text-sm"
      >
        <label className="flex flex-col gap-1">
          Category
          <select
            className={field}
            value={category}
            onChange={(e) => update({ category: e.target.value })}
          >
            <option value="">All</option>
            {(categories.data ?? []).map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          Search
          <input
            className={field}
            value={qDraft}
            onChange={(e) => setQDraft(e.target.value)}
            placeholder="Name or SKU"
          />
        </label>
        <label className="flex items-center gap-2 pb-1">
          <input
            type="checkbox"
            checked={lowStock}
            onChange={(e) => update({ lowStock: e.target.checked ? 'true' : '' })}
          />
          Low stock only
        </label>
        <button
          type="submit"
          className="rounded-md bg-sky-700 px-3 py-1.5 text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
        >
          Search
        </button>
      </form>

      {error ? (
        <ErrorNote message="Could not load products." />
      ) : isPending ? (
        <TableSkeleton rows={8} />
      ) : (
        <>
          <DataTable
            caption="Products"
            columns={columns}
            rows={data.items}
            rowKey={(p) => p.id}
            onRowClick={(p) => update({ product: String(p.id) })}
            emptyMessage="No products match these filters."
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
        <ProductDrawer productId={selected} role={role} onClose={() => update({ product: '' })} />
      ) : null}
    </div>
  );
}
