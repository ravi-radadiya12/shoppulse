import { formatNumber } from '../../lib/format';

interface PaginationProps {
  page: number;
  pageSize: number;
  totalCount: number;
  onPageChange: (page: number) => void;
}

export function Pagination({ page, pageSize, totalCount, onPageChange }: PaginationProps) {
  const pages = Math.max(1, Math.ceil(totalCount / pageSize));
  const btn =
    'rounded-md border border-slate-300 bg-white px-3 py-1 text-sm disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-sky-600';
  return (
    <nav aria-label="Pagination" className="mt-3 flex items-center justify-between gap-2 text-sm">
      <span className="text-slate-600">
        {formatNumber(totalCount)} {totalCount === 1 ? 'result' : 'results'} · page {page} of{' '}
        {pages}
      </span>
      <span className="flex gap-2">
        <button
          type="button"
          className={btn}
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          Previous
        </button>
        <button
          type="button"
          className={btn}
          disabled={page >= pages}
          onClick={() => onPageChange(page + 1)}
        >
          Next
        </button>
      </span>
    </nav>
  );
}
