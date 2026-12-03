import type { ReturnGroup } from '../../services/returnService.js';
import { horizontalBarChart } from '../svgCharts.js';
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
import type { ReturnsAnalysisData } from './types.js';

const groupTable = (label: string, groups: ReturnGroup[]): string =>
  table(
    [
      { header: label, cell: (g: ReturnGroup) => g.key },
      { header: 'Returns', align: 'right', cell: (g) => count(g.returns) },
      { header: 'Share', align: 'right', cell: (g) => pct(g.share) },
      { header: 'Refunds', align: 'right', cell: (g) => inr(g.refundInr) },
    ],
    groups,
  );

export function returnsAnalysisHtml(data: ReturnsAnalysisData, meta: ReportMeta): string {
  const change =
    data.previousReturnRate === 0
      ? null
      : (data.returnRate - data.previousReturnRate) / data.previousReturnRate;
  const cards =
    '<div class="kpis">' +
    kpiCard('Return rate', pct(data.returnRate), changeText(change)) +
    kpiCard('Previous period rate', pct(data.previousReturnRate), 'Same length, just before') +
    kpiCard(
      'Return requests',
      count(data.totalReturns),
      `${count(data.previousTotalReturns)} in previous period`,
    ) +
    '</div>';
  const reasonChart = horizontalBarChart(
    data.byReason.map((g) => ({ label: g.key, value: g.returns })),
    { title: 'Returns by reason', xLabel: 'Returns' },
  );
  const body =
    cards +
    section('Returns by reason', `<div class="chart">${reasonChart}</div>`) +
    section('Returns by category', groupTable('Category', data.byCategory)) +
    section('Most returned products', groupTable('Product', data.topProducts));
  return htmlDocument(meta, body, ['returnRate', 'dateConventions']);
}
