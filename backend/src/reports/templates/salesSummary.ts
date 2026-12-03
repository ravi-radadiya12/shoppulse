import { lineChart, horizontalBarChart } from '../svgCharts.js';
import {
  changeText,
  count,
  htmlDocument,
  inr,
  kpiCard,
  pct,
  section,
  table,
  type ReportMeta,
} from './layout.js';
import type { SalesSummaryData } from './types.js';

const GRAIN_LABEL = { day: 'Daily', week: 'Weekly', month: 'Monthly' } as const;
const TOP_PRODUCT_NAME_CHARS = 40;

export function salesSummaryHtml(data: SalesSummaryData, meta: ReportMeta): string {
  const { kpis } = data;
  const cards =
    '<div class="kpis">' +
    kpiCard('Revenue', inr(kpis.revenue.value), changeText(kpis.revenue.changePct)) +
    kpiCard('Orders', count(kpis.orders.value), changeText(kpis.orders.changePct)) +
    kpiCard('Avg order value', inr(kpis.aov.value), changeText(kpis.aov.changePct)) +
    kpiCard('Return rate', pct(kpis.returnRate.value), changeText(kpis.returnRate.changePct)) +
    '</div>';

  const trend = lineChart(
    data.trend.map((p) => ({ label: p.period, value: p.revenue })),
    {
      title: `${GRAIN_LABEL[data.trendGrain]} revenue`,
      valueFormat: 'currency',
      xLabel: data.trendGrain === 'month' ? 'Month' : 'Period starting',
      yLabel: 'Revenue',
    },
  );
  const byCategory = table(
    [
      { header: 'Category', cell: (c: SalesSummaryData['categories'][number]) => c.name },
      { header: 'Revenue', align: 'right', cell: (c) => inr(c.revenue) },
      { header: 'Orders containing it', align: 'right', cell: (c) => count(c.orders) },
    ],
    data.categories,
  );
  const topChart = horizontalBarChart(
    data.topProducts.map((p) => ({ label: p.name, value: p.revenue })),
    { title: 'Top products by revenue', valueFormat: 'currency', xLabel: 'Revenue' },
  );
  const top = table(
    [
      { header: '#', cell: (p: SalesSummaryData['topProducts'][number]) => p.rank },
      {
        header: 'Product',
        cell: (p) =>
          p.name.length > TOP_PRODUCT_NAME_CHARS
            ? `${p.name.slice(0, TOP_PRODUCT_NAME_CHARS)}…`
            : p.name,
      },
      { header: 'Category', cell: (p) => p.category },
      { header: 'Units', align: 'right', cell: (p) => count(p.units) },
      { header: 'Revenue', align: 'right', cell: (p) => inr(p.revenue) },
    ],
    data.topProducts,
  );

  const body =
    cards +
    section('Revenue trend', `<div class="chart">${trend}</div>`) +
    section('Revenue by category', byCategory) +
    section('Top 10 products', `<div class="chart">${topChart}</div>${top}`);
  return htmlDocument(meta, body, ['revenue', 'orders', 'aov', 'returnRate', 'dateConventions']);
}
