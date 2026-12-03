import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { KpiCard } from './KpiCard';
import { formatCell } from '../../lib/formatCell';
import { monthsBack } from '../../lib/dates';

describe('KpiCard', () => {
  it('shows a rise as green with an up arrow', () => {
    render(<KpiCard label="Revenue" value="₹1" changePct={0.0677} />);
    const change = screen.getByText(/6\.8% up/);
    expect(change).toHaveClass('text-emerald-700');
    expect(change).toHaveTextContent('▲');
  });

  it('shows a rising return rate as bad (red)', () => {
    render(<KpiCard label="Return rate" value="9%" changePct={0.2} inverse />);
    expect(screen.getByText(/20\.0% up/)).toHaveClass('text-red-700');
  });

  it('shows a fall as red, and null as no previous data', () => {
    const { rerender } = render(<KpiCard label="Orders" value="5" changePct={-0.1} />);
    expect(screen.getByText(/10\.0% down/)).toHaveClass('text-red-700');
    rerender(<KpiCard label="Orders" value="5" changePct={null} />);
    expect(screen.getByText('No previous data')).toBeInTheDocument();
  });

  it('shows a skeleton while loading', () => {
    render(<KpiCard label="Orders" loading />);
    expect(screen.queryByText(/vs previous/)).not.toBeInTheDocument();
  });
});

describe('formatCell and monthsBack', () => {
  it('formats by type', () => {
    expect(formatCell('currency', 1245000)).toBe('₹12,45,000');
    expect(formatCell('number', 1234567)).toBe('12,34,567');
    expect(formatCell('percent', 0.091)).toBe('9.1%');
    expect(formatCell('text', null)).toBe('–');
  });

  it('counts months back inclusive of the current month', () => {
    expect(monthsBack('2026-12-14', 12)).toBe('2026-01-01');
    expect(monthsBack('2026-03-05', 12)).toBe('2025-04-01');
  });
});
