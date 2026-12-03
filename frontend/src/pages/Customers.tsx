import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { customersResponseSchema, type Customer } from '@shoppulse/shared';
import { DataTable, type Column } from '../components/ui/DataTable';
import { Pagination } from '../components/ui/Pagination';
import { ErrorNote, TableSkeleton } from '../components/ui/Skeleton';
import { useAuth } from '../hooks/useAuth';
import { apiFetch } from '../lib/apiClient';

const PAGE_SIZE = 20;

const columns: Column<Customer>[] = [
  { key: 'name', header: 'Name' },
  { key: 'city', header: 'City' },
  { key: 'orderCount', header: 'Orders', type: 'number' },
  { key: 'lifetimeValueInr', header: 'Lifetime value', type: 'currency' },
];

export function Customers() {
  const { user } = useAuth();
  const role = user?.role ?? 'none';
  const [page, setPage] = useState(1);
  const { data, isPending, error } = useQuery({
    queryKey: ['customers', 'list', role, page],
    queryFn: () =>
      apiFetch('/api/customers', {
        query: { page, pageSize: PAGE_SIZE },
        schema: customersResponseSchema,
      }),
  });

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Customers</h1>
      {error ? (
        <ErrorNote message="Could not load customers." />
      ) : isPending ? (
        <TableSkeleton rows={8} />
      ) : (
        <>
          <DataTable
            caption="Customers"
            columns={columns}
            rows={data.items}
            rowKey={(c) => c.id}
            maxHeightClass="max-h-[60vh]"
          />
          <Pagination
            page={data.page}
            pageSize={data.pageSize}
            totalCount={data.totalCount}
            onPageChange={setPage}
          />
        </>
      )}
    </div>
  );
}
