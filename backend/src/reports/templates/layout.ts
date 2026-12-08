import { formatINR, formatNumber, formatPercent } from '@shoppulse/shared';
import { METRIC_DEFINITIONS, type DateRange, type MetricTerm } from '../../domain/definitions.js';
import { esc } from '../escape.js';

export const STORE_NAME = 'Lumen & Loom';

/** What every template needs besides its data. */
export interface ReportMeta {
  title: string;
  range: DateRange;
  generatedBy: string;
  /** Display text, already formatted. */
  generatedOn: string;
}

// System fonts only: Chromium needs no network access (plan §12.5).
const CSS = `
  @page { size: A4; margin: 16mm 14mm 18mm 14mm; }
  * { box-sizing: border-box; }
  body { font-family: system-ui, -apple-system, "Segoe UI", "Noto Sans", "DejaVu Sans", Arial, sans-serif;
         font-size: 10pt; color: #1e293b; margin: 0; line-height: 1.4; }
  h1 { font-size: 18pt; margin: 0 0 2pt; }
  h2 { font-size: 12pt; margin: 16pt 0 6pt; break-after: avoid; }
  .store { font-size: 9pt; letter-spacing: .08em; text-transform: uppercase; color: #0f4c75; font-weight: 600; }
  .meta { color: #475569; font-size: 9pt; margin: 4pt 0 10pt; border-bottom: 1px solid #cbd5e1; padding-bottom: 8pt; }
  .meta span { margin-right: 14pt; }
  .kpis { display: flex; gap: 8pt; }
  .kpi { flex: 1; border: 1px solid #cbd5e1; border-radius: 4pt; padding: 7pt 8pt; background: #f8fafc; }
  .kpi .label { font-size: 8pt; color: #475569; text-transform: uppercase; letter-spacing: .04em; }
  .kpi .value { font-size: 15pt; font-weight: 600; margin: 2pt 0; }
  .kpi .change { font-size: 8pt; color: #475569; }
  table { width: 100%; border-collapse: collapse; font-size: 9pt; }
  thead { display: table-header-group; }
  tr { break-inside: avoid; }
  th { text-align: left; background: #e2e8f0; padding: 4pt 6pt; border-bottom: 1px solid #94a3b8; }
  td { padding: 3.5pt 6pt; border-bottom: 1px solid #e2e8f0; }
  .num { text-align: right; font-variant-numeric: tabular-nums; }
  tfoot td { font-weight: 600; border-top: 1px solid #94a3b8; }
  .chart { break-inside: avoid; }
  .chart svg { max-width: 100%; height: auto; }
  .note { font-size: 8pt; color: #475569; margin-top: 14pt; border-top: 1px solid #cbd5e1; padding-top: 6pt; }
  .note p { margin: 2pt 0; }
  .empty { color: #475569; font-style: italic; }
`;

export type Align = 'left' | 'right';

export interface TableColumn<T> {
  header: string;
  align?: Align;
  cell: (row: T) => string | number;
}

/** A table whose cell values are escaped here, so callers pass plain text. */
export function table<T>(
  columns: TableColumn<T>[],
  rows: T[],
  footer?: (string | number)[],
): string {
  if (rows.length === 0) return '<p class="empty">No data for this period.</p>';
  const head = columns
    .map((c) => `<th${c.align === 'right' ? ' class="num"' : ''}>${esc(c.header)}</th>`)
    .join('');
  const body = rows
    .map(
      (row) =>
        `<tr>${columns
          .map((c) => `<td${c.align === 'right' ? ' class="num"' : ''}>${esc(c.cell(row))}</td>`)
          .join('')}</tr>`,
    )
    .join('');
  const foot = footer
    ? `<tfoot><tr>${footer
        .map((v, i) => `<td${columns[i]?.align === 'right' ? ' class="num"' : ''}>${esc(v)}</td>`)
        .join('')}</tr></tfoot>`
    : '';
  return `<table><thead><tr>${head}</tr></thead><tbody>${body}</tbody>${foot}</table>`;
}

export function kpiCard(label: string, value: string, change: string): string {
  return `<div class="kpi"><div class="label">${esc(label)}</div><div class="value">${esc(value)}</div><div class="change">${esc(change)}</div></div>`;
}

/** "+6.8% vs previous period", or "no previous data" when the previous value was 0. */
export function changeText(changePct: number | null): string {
  if (changePct === null) return 'No previous period data';
  const sign = changePct >= 0 ? '+' : '-';
  return `${sign}${formatPercent(Math.abs(changePct), { decimals: 1 })} vs previous period`;
}

export const inr = (n: number): string => formatINR(n);
export const count = (n: number): string => formatNumber(n);
export const pct = (ratio: number): string => formatPercent(ratio, { decimals: 1 });

export function section(heading: string, html: string): string {
  return `<h2>${esc(heading)}</h2>${html}`;
}

/** Wraps a body (already-escaped HTML) in the shared A4 print document. */
// [FLOW 3.3.2] Shared shell used by every template: store name, title, period/who/when header, inline CSS (system fonts, no network) and the metric definitions footer -> HTML string back to templates/index.ts:renderReport
export function htmlDocument(
  meta: ReportMeta,
  body: string,
  definitions: readonly MetricTerm[],
): string {
  const notes = definitions.map((t) => `<p>${esc(METRIC_DEFINITIONS[t])}</p>`).join('');
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${esc(meta.title)}</title><style>${CSS}</style></head><body>
<div class="store">${esc(STORE_NAME)}</div>
<h1>${esc(meta.title)}</h1>
<div class="meta"><span>Period: ${esc(meta.range.from)} to ${esc(meta.range.to)}</span><span>Generated by: ${esc(meta.generatedBy)}</span><span>Generated on: ${esc(meta.generatedOn)}</span></div>
${body}
<div class="note"><p><strong>Definitions</strong></p>${notes}</div>
</body></html>`;
}
