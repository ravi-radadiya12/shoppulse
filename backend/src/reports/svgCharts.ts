import { formatINR, formatNumber, formatPercent } from '@shoppulse/shared';
import { esc } from './escape.js';

// [FLOW 3.3.3] Charts are hand-built inline SVG strings (lineChart/verticalBarChart/horizontalBarChart below), so Chromium needs no JS or chart library; called by templates/*.ts -> embedded in the report HTML
export interface ChartPoint {
  label: string;
  value: number;
}

export type ChartValueFormat = 'currency' | 'number' | 'percent';

export interface ChartOptions {
  width?: number;
  height?: number;
  valueFormat?: ChartValueFormat;
  /** Axis titles. */
  xLabel?: string;
  yLabel?: string;
  /** Screen-reader description of the chart. */
  title: string;
}

// Okabe-Ito blue, the same palette as the dashboard (D-S06-2).
const BAR_COLOR = '#0072B2';
const TEXT = '#334155';
const GRID = '#e2e8f0';
const AXIS = '#94a3b8';
const FONT = 'font-family="system-ui, -apple-system, \'Segoe UI\', Arial, sans-serif"';

const MAX_LABEL_CHARS_X = 14;
const MAX_LABEL_CHARS_Y = 26;
const TICK_COUNT = 4;
const MAX_X_LABELS = 8;

function formatValue(v: number, format: ChartValueFormat, compact: boolean): string {
  if (format === 'currency') return formatINR(v, compact ? { compact: true } : {});
  if (format === 'percent') return formatPercent(v, { decimals: 1 });
  return formatNumber(v);
}

/** Rounds `max` up to 1, 2, 2.5, 5 or 10 times a power of ten so the grid lines are tidy. */
export function niceMax(max: number): number {
  if (!(max > 0)) return 1;
  const exp = Math.pow(10, Math.floor(Math.log10(max)));
  const f = max / exp;
  const step = [1, 2, 2.5, 5, 10].find((s) => f <= s) ?? 10;
  return step * exp;
}

const truncate = (s: string, n: number): string => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const r = (n: number): string => (Math.round(n * 10) / 10).toString();

function wrap(width: number, height: number, title: string, inner: string): string {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" ` +
    `height="${height}" role="img" aria-label="${esc(title)}" ${FONT} font-size="10">${inner}</svg>`
  );
}

function emptyChart(opts: ChartOptions, width: number, height: number): string {
  return wrap(
    width,
    height,
    opts.title,
    `<text x="${width / 2}" y="${height / 2}" text-anchor="middle" fill="${TEXT}">No data for this period</text>`,
  );
}

function axisTitles(
  opts: ChartOptions,
  w: number,
  h: number,
  plot: { l: number; t: number; b: number },
) {
  const x = opts.xLabel
    ? `<text x="${r((plot.l + w) / 2)}" y="${h - 4}" text-anchor="middle" fill="${TEXT}">${esc(opts.xLabel)}</text>`
    : '';
  const y = opts.yLabel
    ? `<text transform="translate(11 ${r((plot.t + h - plot.b) / 2)}) rotate(-90)" text-anchor="middle" fill="${TEXT}">${esc(opts.yLabel)}</text>`
    : '';
  return x + y;
}

/** Vertical grid of y ticks for charts whose values run up the y axis. */
function yGrid(
  max: number,
  fmt: ChartValueFormat,
  plot: { l: number; t: number; w: number; h: number },
): string {
  let out = '';
  for (let i = 0; i <= TICK_COUNT; i++) {
    const v = (max * i) / TICK_COUNT;
    const y = plot.t + plot.h - (plot.h * i) / TICK_COUNT;
    out += `<line x1="${plot.l}" y1="${r(y)}" x2="${plot.l + plot.w}" y2="${r(y)}" stroke="${i === 0 ? AXIS : GRID}" stroke-width="1"/>`;
    out += `<text x="${plot.l - 6}" y="${r(y + 3)}" text-anchor="end" fill="${TEXT}">${esc(formatValue(v, fmt, true))}</text>`;
  }
  return out;
}

/** Line chart of a value over time; points are drawn left to right in the order given. */
export function lineChart(points: ChartPoint[], opts: ChartOptions): string {
  const width = opts.width ?? 640;
  const height = opts.height ?? 240;
  if (points.length === 0) return emptyChart(opts, width, height);
  const fmt = opts.valueFormat ?? 'number';
  const left = opts.yLabel ? 70 : 60;
  const top = 12;
  const bottom = opts.xLabel ? 46 : 32;
  const plot = { l: left, t: top, w: width - left - 16, h: height - top - bottom };
  const max = niceMax(Math.max(...points.map((p) => p.value)));
  const xAt = (i: number): number =>
    points.length === 1 ? plot.l + plot.w / 2 : plot.l + (plot.w * i) / (points.length - 1);
  const yAt = (v: number): number => plot.t + plot.h - (plot.h * v) / max;

  const path = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${r(xAt(i))} ${r(yAt(p.value))}`)
    .join(' ');
  const every = Math.max(1, Math.ceil(points.length / MAX_X_LABELS));
  let labels = '';
  points.forEach((p, i) => {
    if (i % every !== 0) return;
    labels += `<text x="${r(xAt(i))}" y="${plot.t + plot.h + 14}" text-anchor="middle" fill="${TEXT}">${esc(truncate(p.label, MAX_LABEL_CHARS_X))}</text>`;
  });
  const dots =
    points.length <= 31
      ? points
          .map(
            (p, i) =>
              `<circle cx="${r(xAt(i))}" cy="${r(yAt(p.value))}" r="2.5" fill="${BAR_COLOR}"/>`,
          )
          .join('')
      : '';
  return wrap(
    width,
    height,
    opts.title,
    yGrid(max, fmt, plot) +
      `<path d="${path}" fill="none" stroke="${BAR_COLOR}" stroke-width="2" stroke-linejoin="round"/>` +
      dots +
      labels +
      axisTitles(opts, width, height, { l: plot.l, t: plot.t, b: bottom }),
  );
}

/** Vertical bars with the category on x and the value on y. Order is kept as given. */
export function verticalBarChart(points: ChartPoint[], opts: ChartOptions): string {
  const width = opts.width ?? 640;
  const height = opts.height ?? 240;
  if (points.length === 0) return emptyChart(opts, width, height);
  const fmt = opts.valueFormat ?? 'number';
  const left = opts.yLabel ? 70 : 60;
  const top = 18;
  const bottom = opts.xLabel ? 50 : 36;
  const plot = { l: left, t: top, w: width - left - 16, h: height - top - bottom };
  const max = niceMax(Math.max(...points.map((p) => p.value)));
  const slot = plot.w / points.length;
  const barW = Math.min(56, slot * 0.6);
  let bars = '';
  points.forEach((p, i) => {
    const h = (plot.h * p.value) / max;
    const x = plot.l + slot * i + (slot - barW) / 2;
    const y = plot.t + plot.h - h;
    bars += `<rect x="${r(x)}" y="${r(y)}" width="${r(barW)}" height="${r(h)}" fill="${BAR_COLOR}"/>`;
    bars += `<text x="${r(x + barW / 2)}" y="${r(y - 4)}" text-anchor="middle" fill="${TEXT}">${esc(formatValue(p.value, fmt, true))}</text>`;
    bars += `<text x="${r(x + barW / 2)}" y="${plot.t + plot.h + 14}" text-anchor="middle" fill="${TEXT}">${esc(truncate(p.label, MAX_LABEL_CHARS_X))}</text>`;
  });
  return wrap(
    width,
    height,
    opts.title,
    yGrid(max, fmt, plot) +
      bars +
      axisTitles(opts, width, height, { l: plot.l, t: plot.t, b: bottom }),
  );
}

/** Horizontal bars with names on y (good for long names) and the value on x. Order is kept. */
export function horizontalBarChart(points: ChartPoint[], opts: ChartOptions): string {
  const width = opts.width ?? 640;
  const rowH = 22;
  const top = 8;
  const bottom = opts.xLabel ? 40 : 26;
  const height = opts.height ?? Math.max(120, top + bottom + rowH * points.length);
  if (points.length === 0) return emptyChart(opts, width, height);
  const fmt = opts.valueFormat ?? 'number';
  const left = 170;
  const right = 70;
  const plot = { l: left, t: top, w: width - left - right, h: height - top - bottom };
  const max = niceMax(Math.max(...points.map((p) => p.value)));
  const slot = plot.h / points.length;
  const barH = Math.min(16, slot * 0.7);
  let grid = '';
  for (let i = 0; i <= TICK_COUNT; i++) {
    const x = plot.l + (plot.w * i) / TICK_COUNT;
    grid += `<line x1="${r(x)}" y1="${plot.t}" x2="${r(x)}" y2="${plot.t + plot.h}" stroke="${i === 0 ? AXIS : GRID}" stroke-width="1"/>`;
    grid += `<text x="${r(x)}" y="${plot.t + plot.h + 14}" text-anchor="middle" fill="${TEXT}">${esc(formatValue((max * i) / TICK_COUNT, fmt, true))}</text>`;
  }
  let bars = '';
  points.forEach((p, i) => {
    const w = (plot.w * p.value) / max;
    const y = plot.t + slot * i + (slot - barH) / 2;
    bars += `<rect x="${plot.l}" y="${r(y)}" width="${r(w)}" height="${r(barH)}" fill="${BAR_COLOR}"/>`;
    bars += `<text x="${plot.l - 6}" y="${r(y + barH / 2 + 3)}" text-anchor="end" fill="${TEXT}">${esc(truncate(p.label, MAX_LABEL_CHARS_Y))}</text>`;
    bars += `<text x="${r(plot.l + w + 4)}" y="${r(y + barH / 2 + 3)}" fill="${TEXT}">${esc(formatValue(p.value, fmt, true))}</text>`;
  });
  const xTitle = opts.xLabel
    ? `<text x="${r(plot.l + plot.w / 2)}" y="${height - 4}" text-anchor="middle" fill="${TEXT}">${esc(opts.xLabel)}</text>`
    : '';
  return wrap(width, height, opts.title, grid + bars + xTitle);
}
