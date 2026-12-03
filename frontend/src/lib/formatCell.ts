import { formatDate, formatINR, formatNumber, formatPercent } from './format';

export type ColumnType = 'text' | 'number' | 'currency' | 'percent' | 'date';

export function formatCell(type: ColumnType, value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') return '–';
  switch (type) {
    case 'currency':
      return formatINR(Number(value));
    case 'number':
      return formatNumber(Number(value));
    case 'percent':
      return formatPercent(Number(value));
    case 'date':
      return formatDate(String(value));
    case 'text':
      return String(value);
  }
}
