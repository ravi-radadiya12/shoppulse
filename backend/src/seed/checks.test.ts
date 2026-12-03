import { describe, expect, it } from 'vitest';
import { checkFacts, checkInvariants, runChecks, type Snapshot } from './checks.js';

const range = { from: '2026-11-01', to: '2026-11-30' };
const cat = (category: string, revenue: number, rate: number, mainReason = 'changed_mind') => ({
  category,
  revenue,
  returns: 10,
  deliveredItems: 100,
  rate,
  mainReason,
  mainReasonShare: 0.4,
});

function good(): Snapshot {
  const cats = [
    cat('Kurtas', 5_000_000, 0.03),
    cat('Sarees', 3_000_000, 0.02),
    cat('Dresses', 3_600_000, 0.09, 'defect'),
    cat('Tops', 900_000, 0.04),
    cat('Accessories', 400_000, 0.01),
  ];
  const kpi = { revenue: 1, orders: 1, aov: 1, returnRate: 0.08 };
  return {
    demoToday: '2026-12-02',
    heroProduct: 'Indigo Block-Print Kurta',
    ranges: {
      lastMonth: range,
      monthBefore: range,
      thisMonth: range,
      last30Days: range,
      previous30Days: range,
      last12Months: range,
    },
    counts: {
      users: 2,
      categories: 5,
      customers: 400,
      products: 60,
      activeProducts: 58,
      orders: 3000,
      orderItems: 6600,
      returns: 230,
      deliveredOrders: 2700,
    },
    topProductsLastMonth: [
      {
        rank: 1,
        productId: 1,
        sku: 'KUR-001',
        name: 'Indigo Block-Print Kurta',
        category: 'Kurtas',
        revenue: 200,
        units: 9,
      },
      {
        rank: 2,
        productId: 2,
        sku: 'SAR-001',
        name: 'Banarasi Silk Saree',
        category: 'Sarees',
        revenue: 100,
        units: 2,
      },
    ],
    revenue: {
      lastMonth: 120,
      monthBefore: 100,
      changePct: 20,
      thisMonthToDate: 10,
      changePctToDate: -91.67,
    },
    lowStock: [0, 0, 3, 4, 5, 6, 7].map((stockQty, i) => ({
      id: i + 1,
      sku: `X-${i}`,
      name: `P${i}`,
      stockQty,
      reorderLevel: 10,
    })),
    returnRate: {
      lastMonth: { returns: 44, delivered: 400, rate: 0.11 },
      monthBefore: { returns: 21, delivered: 300, rate: 0.07 },
      last12Months: { returns: 230, delivered: 2700, rate: 0.085 },
    },
    kurtaSizeIssue: { returns: 20, sizeIssue: 9, share: 0.45 },
    categoriesLastMonth: cats,
    categories12Months: cats,
    cancelled: {
      lastMonth: { cancelled: 28, orders: 400, share: 0.07 },
      overall: { cancelled: 210, orders: 3000, share: 0.07 },
    },
    kpisLast30Days: {
      current: kpi,
      previous: kpi,
      changePct: { revenue: 0, orders: 0, aov: 0, returnRatePoints: 0 },
    },
    invariants: {
      orderTotalMismatches: 0,
      ordersWithoutItems: 0,
      negativeStock: 0,
      invalidEnumRows: 0,
      deliveredBeforeCreated: 0,
      deliveredAtInconsistent: 0,
      returnsOnUndeliveredOrders: 0,
      refundAboveItemValue: 0,
      recentOrdersWithBadStatus: 0,
      statusShare: { delivered: 0.9, shipped: 0.02, placed: 0.01, cancelled: 0.07 },
      paymentShare: { upi: 0.52, card: 0.22, cod: 0.2, netbanking: 0.06 },
    },
  };
}

const failing = (results: { ok: boolean; name: string }[]): string[] =>
  results.filter((r) => !r.ok).map((r) => r.name);

describe('seed checks', () => {
  it('passes a healthy snapshot', () => {
    expect(failing(runChecks(good()))).toEqual([]);
  });

  it('fails fact 1 when another product is on top or the lead is thin', () => {
    const s = good();
    const [a, b] = s.topProductsLastMonth;
    if (!a || !b) throw new Error('setup');
    s.topProductsLastMonth = [
      { ...b, rank: 1 },
      { ...a, rank: 2 },
    ];
    expect(failing(checkFacts(s))).toEqual(['Fact 1: hero product is #1 by revenue last month']);
    const thin = good();
    if (thin.topProductsLastMonth[1]) thin.topProductsLastMonth[1].revenue = 190;
    expect(failing(checkFacts(thin))).toHaveLength(1);
  });

  it('fails fact 2 outside 18% to 22%', () => {
    for (const changePct of [17.9, 22.1]) {
      const s = good();
      s.revenue.changePct = changePct;
      expect(failing(checkFacts(s))).toHaveLength(1);
    }
  });

  it('fails fact 3 unless there are 7 low-stock products with 2 at zero', () => {
    const s = good();
    s.lowStock = s.lowStock.slice(1);
    expect(failing(checkFacts(s))).toHaveLength(1);
    const t = good();
    t.lowStock = t.lowStock.map((p) => ({ ...p, stockQty: p.stockQty + 1 }));
    expect(failing(checkFacts(t))).toHaveLength(1);
  });

  it('fails fact 4 when the rates or the size_issue share are off', () => {
    const rates = good();
    rates.returnRate.lastMonth.rate = 0.08;
    expect(failing(checkFacts(rates))).toHaveLength(1);
    const share = good();
    share.kurtaSizeIssue.share = 0.2;
    expect(failing(checkFacts(share))).toHaveLength(1);
  });

  it('fails fact 5 when Dresses are not the top returners, or not for defects', () => {
    const s = good();
    s.categories12Months = s.categories12Months.map((c) =>
      c.category === 'Tops' ? { ...c, rate: 0.2 } : c,
    );
    expect(failing(checkFacts(s))).toHaveLength(1);
    const t = good();
    t.categories12Months = t.categories12Months.map((c) =>
      c.category === 'Dresses' ? { ...c, mainReason: 'changed_mind' } : c,
    );
    expect(failing(checkFacts(t))).toHaveLength(1);
  });

  it('fails fact 6 when the cancelled share is far from 7%', () => {
    const s = good();
    s.cancelled.lastMonth.share = 0.2;
    expect(failing(checkFacts(s))).toHaveLength(1);
  });

  it('flags each broken invariant', () => {
    const keys = [
      'orderTotalMismatches',
      'ordersWithoutItems',
      'negativeStock',
      'invalidEnumRows',
      'deliveredBeforeCreated',
      'deliveredAtInconsistent',
      'returnsOnUndeliveredOrders',
      'refundAboveItemValue',
      'recentOrdersWithBadStatus',
    ] as const;
    for (const key of keys) {
      const s = good();
      s.invariants[key] = 1;
      expect(failing(checkInvariants(s))).toHaveLength(1);
    }
  });

  it('flags row counts and mixes outside their ranges', () => {
    const rows = good();
    rows.counts.orders = 900;
    expect(failing(checkInvariants(rows))).toHaveLength(1);
    const mix = good();
    mix.invariants.paymentShare.upi = 0.9;
    expect(failing(checkInvariants(mix))).toHaveLength(1);
    const returns = good();
    returns.counts.returns = 600;
    expect(failing(checkInvariants(returns))).toHaveLength(1);
  });
});
