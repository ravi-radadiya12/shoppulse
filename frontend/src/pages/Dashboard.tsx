import { useQuery } from '@tanstack/react-query';
import { kpisResponseSchema } from '@shoppulse/shared';
import { useAuth } from '../hooks/useAuth';
import { apiFetch } from '../lib/apiClient';
import { formatINR, formatNumber, formatPercent } from '../lib/format';
import { KpiCard } from '../features/dashboard/KpiCard';
import { LowStockTable } from '../features/dashboard/LowStockTable';
import { SummaryCard } from '../features/dashboard/SummaryCard';
import { RecentOrders } from '../features/dashboard/RecentOrders';
import { RevenueChart } from '../features/dashboard/RevenueChart';
import { TopProductsChart } from '../features/dashboard/TopProductsChart';
import { ErrorNote } from '../components/ui/Skeleton';

export function Dashboard() {
  const { user } = useAuth();
  const role = user?.role ?? 'none';
  // [FLOW 4.9] fetch KPIs with React Query; role is in the queryKey so switching user/role never shows another role's cached (masked or unmasked) data
  const kpis = useQuery({
    queryKey: ['dashboard', 'kpis', role],
    // [FLOW 4.9.1] GET /api/dashboard/kpis via apiFetch (Bearer attached, FLOW 4.3); no query -> backend default range -> routes/dashboard.ts (FLOW 4.12 chain starts at 4.10)
    queryFn: () => apiFetch('/api/dashboard/kpis', { schema: kpisResponseSchema }),
  });
  const k = kpis.data;
  const loading = kpis.isPending;

  return (
    <div className="@container space-y-4">
      <h1 className="text-xl font-semibold">Dashboard</h1>
      {kpis.error ? <ErrorNote message="Could not load the KPIs." /> : null}
      <div className="grid grid-cols-1 gap-4 @lg:grid-cols-2 @4xl:grid-cols-4">
        {/* [FLOW 4.9.2] response k (typed by shared/src/api/dashboard.ts) is formatted at display time only (money stays plain rupees in the API) -> features/dashboard/KpiCard.tsx; end of the KPI path */}
        <KpiCard
          label="Revenue"
          loading={loading}
          value={k ? formatINR(k.revenue.value) : undefined}
          changePct={k?.revenue.changePct}
        />
        <KpiCard
          label="Orders"
          loading={loading}
          value={k ? formatNumber(k.orders.value) : undefined}
          changePct={k?.orders.changePct}
        />
        <KpiCard
          label="Average order value"
          loading={loading}
          value={k ? formatINR(k.aov.value) : undefined}
          changePct={k?.aov.changePct}
        />
        <KpiCard
          label="Return rate"
          inverse
          loading={loading}
          value={k ? formatPercent(k.returnRate.value) : undefined}
          changePct={k?.returnRate.changePct}
        />
      </div>
      <div id="dashboard-summary-slot" data-testid="summary-slot">
        <SummaryCard role={role} from={k?.from} to={k?.to} />
      </div>
      <div className="grid grid-cols-1 gap-4 @4xl:grid-cols-2">
        <RevenueChart role={role} rangeFrom={k?.from} rangeTo={k?.to} />
        <TopProductsChart role={role} from={k?.from} to={k?.to} />
      </div>
      <div className="grid grid-cols-1 gap-4 @5xl:grid-cols-2">
        <LowStockTable role={role} />
        {/* [FLOW 4.11] orders branch: RecentOrders calls GET /api/orders -> backend routes/orders.ts (FLOW 4.11.1) */}
        <RecentOrders role={role} />
      </div>
    </div>
  );
}
