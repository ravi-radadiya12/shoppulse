import { formatINR, formatNumber, formatPercent, type ValueFormat } from '@shoppulse/shared';

/** Okabe-Ito palette: distinguishable under the common kinds of color blindness. */
export const CHART_COLORS = [
  '#0072B2',
  '#E69F00',
  '#009E73',
  '#CC79A7',
  '#56B4E9',
  '#D55E00',
  '#F0E442',
] as const;

export const chartTheme = {
  grid: '#e2e8f0',
  axis: '#475569',
  tooltipBackground: '#ffffff',
  fontSize: 12,
} as const;

export function seriesColor(index: number): string {
  return CHART_COLORS[index % CHART_COLORS.length] ?? CHART_COLORS[0];
}

/** Short labels for axes: ₹12L, 45K, 9%. */
export function formatAxisTick(value: number, format: ValueFormat): string {
  switch (format) {
    case 'currency':
      return formatINR(value, { compact: true });
    case 'percent':
      return formatPercent(value, { decimals: 0 });
    case 'number':
      return new Intl.NumberFormat('en-IN', {
        notation: 'compact',
        maximumFractionDigits: 1,
      }).format(value);
  }
}

/** Full values for tooltips: ₹12,45,000. */
export function formatTooltipValue(value: number, format: ValueFormat): string {
  switch (format) {
    case 'currency':
      return formatINR(value);
    case 'percent':
      return formatPercent(value);
    case 'number':
      return formatNumber(value);
  }
}
