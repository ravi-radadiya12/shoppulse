import type { DateRange } from '../domain/definitions.js';

/** Everything seed:verify measures. Built from SQL in verify.ts; judged here without a database. */

export interface TopProduct {
  rank: number;
  productId: number;
  sku: string;
  name: string;
  category: string;
  revenue: number;
  units: number;
}

export interface LowStockProduct {
  id: number;
  sku: string;
  name: string;
  stockQty: number;
  reorderLevel: number;
}

export interface RateStat {
  returns: number;
  delivered: number;
  /** returns / delivered, as a fraction (0.11 = 11%). */
  rate: number;
}

export interface CategoryStat {
  category: string;
  revenue: number;
  returns: number;
  deliveredItems: number;
  rate: number;
  mainReason: string;
  mainReasonShare: number;
}

export interface Kpis {
  revenue: number;
  orders: number;
  aov: number;
  returnRate: number;
}

export interface Invariants {
  orderTotalMismatches: number;
  ordersWithoutItems: number;
  negativeStock: number;
  invalidEnumRows: number;
  deliveredBeforeCreated: number;
  deliveredAtInconsistent: number;
  returnsOnUndeliveredOrders: number;
  refundAboveItemValue: number;
  recentOrdersWithBadStatus: number;
  /** Fractions of all orders. */
  statusShare: { delivered: number; shipped: number; placed: number; cancelled: number };
  paymentShare: { upi: number; card: number; cod: number; netbanking: number };
}

export interface Snapshot {
  demoToday: string;
  heroProduct: string;
  ranges: {
    lastMonth: DateRange;
    monthBefore: DateRange;
    thisMonth: DateRange;
    last30Days: DateRange;
    previous30Days: DateRange;
    last12Months: DateRange;
  };
  counts: {
    users: number;
    categories: number;
    customers: number;
    products: number;
    activeProducts: number;
    orders: number;
    orderItems: number;
    returns: number;
    deliveredOrders: number;
  };
  topProductsLastMonth: TopProduct[];
  revenue: {
    lastMonth: number;
    monthBefore: number;
    changePct: number;
    thisMonthToDate: number;
    /** This month to date versus the whole of last month (what "this month so far" questions ask). */
    changePctToDate: number;
  };
  lowStock: LowStockProduct[];
  returnRate: { lastMonth: RateStat; monthBefore: RateStat; last12Months: RateStat };
  kurtaSizeIssue: { returns: number; sizeIssue: number; share: number };
  categoriesLastMonth: CategoryStat[];
  categories12Months: CategoryStat[];
  cancelled: {
    lastMonth: { cancelled: number; orders: number; share: number };
    overall: { cancelled: number; orders: number; share: number };
  };
  kpisLast30Days: {
    current: Kpis;
    previous: Kpis;
    changePct: { revenue: number; orders: number; aov: number; returnRatePoints: number };
  };
  invariants: Invariants;
}

export interface CheckResult {
  name: string;
  ok: boolean;
  detail: string;
}

const check = (name: string, ok: boolean, detail: string): CheckResult => ({ name, ok, detail });
const pct = (fraction: number): string => `${(fraction * 100).toFixed(1)}%`;
const between = (n: number, lo: number, hi: number): boolean => n >= lo && n <= hi;

/** Planted facts 1–6 (plan §7.4). */
export function checkFacts(s: Snapshot): CheckResult[] {
  const results: CheckResult[] = [];

  const [first, second] = s.topProductsLastMonth;
  results.push(
    check(
      'Fact 1: hero product is #1 by revenue last month',
      first?.name === s.heroProduct && !!second && first.revenue > second.revenue * 1.15,
      first && second
        ? `${first.name} ${first.revenue} vs #2 ${second.name} ${second.revenue}`
        : 'fewer than two products sold last month',
    ),
  );

  results.push(
    check(
      'Fact 2: last month revenue is 18% to 22% above the month before',
      between(s.revenue.changePct, 18, 22),
      `${s.revenue.changePct.toFixed(2)}%`,
    ),
  );

  const zero = s.lowStock.filter((p) => p.stockQty === 0).length;
  results.push(
    check(
      'Fact 3: exactly 7 active low-stock products, 2 at zero stock',
      s.lowStock.length === 7 && zero === 2,
      `${s.lowStock.length} low-stock, ${zero} at zero`,
    ),
  );

  results.push(
    check(
      'Fact 4a: return rate rises from about 7% to about 11%',
      between(s.returnRate.monthBefore.rate, 0.06, 0.08) &&
        between(s.returnRate.lastMonth.rate, 0.1, 0.12),
      `${pct(s.returnRate.monthBefore.rate)} -> ${pct(s.returnRate.lastMonth.rate)}`,
    ),
  );
  results.push(
    check(
      'Fact 4b: about 45% of last month Kurta returns are size_issue',
      s.kurtaSizeIssue.returns >= 5 && between(s.kurtaSizeIssue.share, 0.4, 0.5),
      `${s.kurtaSizeIssue.sizeIssue} of ${s.kurtaSizeIssue.returns} (${pct(s.kurtaSizeIssue.share)})`,
    ),
  );

  const byRate = [...s.categories12Months].sort((a, b) => b.rate - a.rate);
  const byRevenue = [...s.categories12Months].sort((a, b) => b.revenue - a.revenue);
  const dresses = s.categories12Months.find((c) => c.category === 'Dresses');
  const dressRank = byRevenue.findIndex((c) => c.category === 'Dresses') + 1;
  results.push(
    check(
      'Fact 5: Dresses have top-2 revenue, the highest return rate, mostly defects',
      !!dresses &&
        byRate[0]?.category === 'Dresses' &&
        dressRank >= 1 &&
        dressRank <= 2 &&
        dresses.mainReason === 'defect',
      dresses
        ? `revenue rank ${dressRank}, return rate ${pct(dresses.rate)} (highest: ${byRate[0]?.category}), main reason ${dresses.mainReason}`
        : 'no Dresses data',
    ),
  );

  results.push(
    check(
      'Fact 6: about 7% of orders are cancelled',
      between(s.cancelled.lastMonth.share, 0.05, 0.09) &&
        between(s.cancelled.overall.share, 0.05, 0.09),
      `last month ${pct(s.cancelled.lastMonth.share)}, overall ${pct(s.cancelled.overall.share)}`,
    ),
  );

  return results;
}

/** Data integrity and distribution checks. */
export function checkInvariants(s: Snapshot): CheckResult[] {
  const i = s.invariants;
  const c = s.counts;
  const zero = (name: string, n: number): CheckResult => check(name, n === 0, `${n} rows`);
  const returnShare = c.deliveredOrders === 0 ? 0 : c.returns / c.deliveredOrders;

  return [
    zero('Every order total equals the sum of its items', i.orderTotalMismatches),
    zero('Every order has at least one item', i.ordersWithoutItems),
    zero('No negative stock', i.negativeStock),
    zero('All status, payment and reason values are valid', i.invalidEnumRows),
    zero('delivered_at is after created_at', i.deliveredBeforeCreated),
    zero('delivered_at is set exactly for delivered orders', i.deliveredAtInconsistent),
    zero('Returns exist only for delivered orders', i.returnsOnUndeliveredOrders),
    zero('No refund is above its item value', i.refundAboveItemValue),
    zero('Orders from the last 3 days are placed or shipped', i.recentOrdersWithBadStatus),
    check(
      '2 users, 400 customers, 5 categories, 60 products',
      c.users === 2 && c.customers === 400 && c.categories === 5 && c.products === 60,
      `${c.users} users, ${c.customers} customers, ${c.categories} categories, ${c.products} products`,
    ),
    check('Order count is about 3,000', between(c.orders, 2700, 3300), `${c.orders} orders`),
    check('Item count is about 6,500', between(c.orderItems, 5800, 7300), `${c.orderItems} items`),
    check(
      'Returns are about 7% to 11% of delivered orders',
      between(returnShare, 0.07, 0.11),
      pct(returnShare),
    ),
    check(
      'Delivered share is 83% to 92%, cancelled 5% to 9%',
      between(i.statusShare.delivered, 0.83, 0.92) && between(i.statusShare.cancelled, 0.05, 0.09),
      `delivered ${pct(i.statusShare.delivered)}, cancelled ${pct(i.statusShare.cancelled)}`,
    ),
    check(
      'Payment mix is near UPI 52 / card 22 / COD 20 / net banking 6',
      between(i.paymentShare.upi, 0.47, 0.57) &&
        between(i.paymentShare.card, 0.17, 0.27) &&
        between(i.paymentShare.cod, 0.15, 0.25) &&
        between(i.paymentShare.netbanking, 0.03, 0.09),
      `upi ${pct(i.paymentShare.upi)}, card ${pct(i.paymentShare.card)}, cod ${pct(i.paymentShare.cod)}, netbanking ${pct(i.paymentShare.netbanking)}`,
    ),
  ];
}

export function runChecks(s: Snapshot): CheckResult[] {
  return [...checkFacts(s), ...checkInvariants(s)];
}
