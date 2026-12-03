import { describe, expect, it } from 'vitest';
import { generateDataset } from './generate.js';
import { dayDiff } from './dates.js';

const istDay = (iso: string): string =>
  new Date(new Date(iso).getTime() + 330 * 60_000).toISOString().slice(0, 10);

describe('generateDataset', () => {
  const today = '2026-12-02';
  const data = generateDataset(today);

  it('is deterministic', () => {
    expect(generateDataset(today)).toEqual(data);
  });

  it('has the specified sizes', () => {
    expect(data.customers).toHaveLength(400);
    expect(data.products).toHaveLength(60);
    expect(data.categories.map((c) => c.name)).toEqual([
      'Kurtas',
      'Sarees',
      'Dresses',
      'Tops',
      'Accessories',
    ]);
    expect(data.orders.length).toBeGreaterThan(2700);
    expect(data.orders.length).toBeLessThan(3300);
    const prices = data.products.map((p) => p.priceInr);
    expect(Math.min(...prices)).toBe(399);
    expect(Math.max(...prices)).toBe(6999);
    for (const p of data.products) {
      expect(p.costInr).toBeGreaterThanOrEqual(p.priceInr * 0.4 - 1);
      expect(p.costInr).toBeLessThanOrEqual(p.priceInr * 0.6 + 1);
    }
  });

  it('keeps order totals, dates and returns consistent', () => {
    const sums = new Map<number, number>();
    for (const it of data.orderItems) {
      sums.set(it.orderId, (sums.get(it.orderId) ?? 0) + it.quantity * it.unitPriceInr);
    }
    const byOrder = new Map(data.orders.map((o) => [o.id, o]));
    for (const o of data.orders) {
      expect(o.totalInr).toBe(sums.get(o.id));
      expect(o.deliveredAt === null).toBe(o.status !== 'delivered');
      if (o.deliveredAt) expect(new Date(o.deliveredAt) > new Date(o.createdAt)).toBe(true);
      if (dayDiff(istDay(o.createdAt), today) <= 3) {
        expect(['placed', 'shipped']).toContain(o.status);
      }
    }
    const items = new Map(data.orderItems.map((i) => [i.id, i]));
    for (const r of data.returns) {
      expect(byOrder.get(r.orderId)?.status).toBe('delivered');
      const item = items.get(r.orderItemId);
      expect(item?.orderId).toBe(r.orderId);
      expect(r.refundInr).toBeGreaterThan(0);
      expect(r.refundInr).toBeLessThanOrEqual((item?.quantity ?? 0) * (item?.unitPriceInr ?? 0));
    }
  });

  it('gives every customer a signup date before their first order', () => {
    const first = new Map<number, string>();
    for (const o of data.orders) if (!first.has(o.customerId)) first.set(o.customerId, o.createdAt);
    for (const c of data.customers) {
      const f = first.get(c.id);
      if (f) expect(new Date(c.createdAt) <= new Date(f)).toBe(true);
    }
  });

  it('plants the hero product, low stock and an inactive pair', () => {
    expect(
      data.products.some((p) => p.name === 'Indigo Block-Print Kurta' && p.sku === 'KUR-001'),
    ).toBe(true);
    const low = data.products.filter((p) => p.isActive && p.stockQty <= p.reorderLevel);
    expect(low).toHaveLength(7);
    expect(low.filter((p) => p.stockQty === 0)).toHaveLength(2);
    expect(data.products.filter((p) => !p.isActive)).toHaveLength(2);
  });

  it('holds revenue growth between 18% and 22% for another date too', () => {
    const other = generateDataset('2026-11-20');
    const rev = (from: string, to: string): number =>
      other.orders
        .filter(
          (o) =>
            o.status !== 'cancelled' && istDay(o.createdAt) >= from && istDay(o.createdAt) <= to,
        )
        .reduce((s, o) => s + o.totalInr, 0);
    const growth = rev('2026-10-01', '2026-10-31') / rev('2026-09-01', '2026-09-30');
    expect(growth).toBeGreaterThan(1.18);
    expect(growth).toBeLessThan(1.22);
  });
});
