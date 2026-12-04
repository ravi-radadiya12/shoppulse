import { lastMonth, type DateRange } from '../domain/definitions.js';
import {
  CATEGORIES,
  CITIES,
  FIRST_NAMES,
  LAST_NAMES,
  PRODUCTS,
  REORDER_BASE,
  SKU_PREFIX,
} from './catalog.js';
import {
  addDays,
  dayDiff,
  fullMonthBeforeLast,
  inRange,
  istStartMs,
  monthStartBack,
  toIso,
  weekday,
} from './dates.js';
import { PLANTED, RETURN_REASONS, type ReturnReason } from './plantedFacts.js';
import { createRng, type Rng } from './random.js';

export type OrderStatus = 'placed' | 'shipped' | 'delivered' | 'cancelled';
export type PaymentMethod = 'upi' | 'card' | 'cod' | 'netbanking';
export type ReturnStatus = 'requested' | 'approved' | 'refunded' | 'rejected';

export interface CategoryRow {
  id: number;
  name: string;
}
export interface ProductRow {
  id: number;
  sku: string;
  name: string;
  description: string;
  categoryId: number;
  priceInr: number;
  costInr: number;
  stockQty: number;
  reorderLevel: number;
  isActive: boolean;
  createdAt: string;
}
export interface CustomerRow {
  id: number;
  name: string;
  email: string;
  phone: string;
  city: string;
  state: string;
  createdAt: string;
}
export interface OrderRow {
  id: number;
  customerId: number;
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  totalInr: number;
  city: string;
  state: string;
  createdAt: string;
  deliveredAt: string | null;
}
export interface OrderItemRow {
  id: number;
  orderId: number;
  productId: number;
  quantity: number;
  unitPriceInr: number;
}
export interface ReturnRow {
  id: number;
  orderId: number;
  orderItemId: number;
  reason: ReturnReason;
  refundInr: number;
  status: ReturnStatus;
  createdAt: string;
}

export interface Dataset {
  today: string;
  categories: CategoryRow[];
  products: ProductRow[];
  customers: CustomerRow[];
  orders: OrderRow[];
  orderItems: OrderItemRow[];
  returns: ReturnRow[];
}

// Spec numbers from plan §7.4. They only matter for building the data, so they stay here.
const TARGET_ORDERS = 3000;
const CUSTOMER_COUNT = 400;
const WEEKEND_LIFT = 1.15;
/** Relative order volume per calendar month (index 0 = January): festive peak, winter dip. */
const MONTH_WEIGHT = [0.7, 0.7, 0.9, 0.95, 1, 0.95, 0.95, 1.05, 1.1, 1.5, 1.6, 1.15];
const ITEM_COUNT_WEIGHTS = [0.28, 0.36, 0.22, 0.14]; // 1..4 items, mean about 2.2
const PAYMENT: readonly [PaymentMethod, number][] = [
  ['upi', 52],
  ['card', 22],
  ['cod', 20],
  ['netbanking', 6],
];
const CATEGORY_POPULARITY = { Kurtas: 1.3, Sarees: 0.8, Dresses: 1.1, Tops: 1, Accessories: 1 };
const HOUR_WEIGHTS = [1, 1, 1, 1, 1, 2, 3, 4, 5, 6, 6, 7, 7, 7, 7, 7, 8, 9, 10, 11, 12, 11, 8, 4];
const RETURN_MIN_DAYS = 1;
const RETURN_MAX_DAYS = 10;
const RECENT_DAYS = 14;
const END_OF_DAY_MS = 86_400_000 - 60_000;

interface Draft {
  day: string;
  ms: number;
  customerIdx: number;
  /** product index in PRODUCTS, quantity */
  items: { p: number; qty: number }[];
  status: OrderStatus;
  payment: PaymentMethod;
  deliveredMs: number | null;
}

function draftTotal(draft: Draft, price: readonly number[]): number {
  let sum = 0;
  for (const it of draft.items) sum += it.qty * (price[it.p] as number);
  return sum;
}

function pickStatus(rng: Rng, age: number): OrderStatus {
  if (age <= 3) return rng.weightedPick(['placed', 'shipped'] as const, [55, 45]);
  if (age <= RECENT_DAYS) {
    return rng.weightedPick(['placed', 'shipped', 'delivered', 'cancelled'] as const, [
      8,
      40,
      45,
      PLANTED.cancelRate * 100,
    ]);
  }
  return rng.weightedPick(['delivered', 'cancelled'] as const, [
    100 - PLANTED.cancelRate * 100,
    PLANTED.cancelRate * 100,
  ]);
}

/** Builds the full demo dataset for `today` (a `YYYY-MM-DD` string). Pure and deterministic. */
export function generateDataset(today: string): Dataset {
  const rng = createRng();
  const endOfToday = istStartMs(today) + END_OF_DAY_MS;

  // Categories and products ------------------------------------------------------------------
  const categories: CategoryRow[] = CATEGORIES.map((name, i) => ({ id: i + 1, name }));
  const categoryId = new Map(categories.map((c) => [c.name, c.id]));
  const windowStart = monthStartBack(today, 11);
  const stockOverride = new Map<string, number>();
  for (const n of PLANTED.zeroStock) stockOverride.set(n, 0);
  for (const n of PLANTED.inactive) stockOverride.set(n, 0);

  const counters: Record<string, number> = {};
  const products: ProductRow[] = PRODUCTS.map((p, i) => {
    counters[p.category] = (counters[p.category] ?? 0) + 1;
    const sku = `${SKU_PREFIX[p.category]}-${String(counters[p.category]).padStart(3, '0')}`;
    const reorder = REORDER_BASE[p.category] + rng.int(-3, 3);
    const isLow = PLANTED.lowStock.includes(p.name);
    const forced = stockOverride.get(p.name);
    const stock =
      forced ?? (isLow ? rng.int(1, Math.max(1, reorder - 2)) : reorder + rng.int(15, 150));
    return {
      id: i + 1,
      sku,
      name: p.name,
      description: p.description,
      categoryId: categoryId.get(p.category) as number,
      priceInr: p.price,
      costInr: Math.round(p.price * rng.float(0.4, 0.6)),
      stockQty: stock,
      reorderLevel: reorder,
      isActive: !PLANTED.inactive.includes(p.name),
      createdAt: toIso(istStartMs(addDays(windowStart, -rng.int(30, 300)))),
    };
  });
  const price = products.map((p) => p.priceInr);
  const heroIdx = PRODUCTS.findIndex((p) => p.name === PLANTED.heroProduct);
  if (heroIdx < 0) throw new Error(`Hero product "${PLANTED.heroProduct}" is not in the catalog`);
  const productWeight = PRODUCTS.map((p, i) => {
    if (i === heroIdx) return PLANTED.heroWeight;
    const base = (0.6 + rng.next() * 1.4) * CATEGORY_POPULARITY[p.category];
    return products[i]?.isActive ? base : base * 0.3;
  });

  // Customers (created dates are fixed after the orders exist) ------------------------------
  const emails = new Set<string>();
  const customerBase = Array.from({ length: CUSTOMER_COUNT }, (_, i) => {
    const first = rng.pick(FIRST_NAMES);
    const last = rng.pick(LAST_NAMES);
    const city = rng.weightedPick(
      CITIES,
      CITIES.map((c) => c.weight),
    );
    let email = `${first}.${last}@example.com`.toLowerCase();
    if (emails.has(email)) email = `${first}.${last}${i + 1}@example.com`.toLowerCase();
    emails.add(email);
    const phone = `+91 9${rng.int(100, 999)}${rng.int(100_000, 999_999)}`;
    return { name: `${first} ${last}`, email, phone, city: city.name, state: city.state };
  });
  const customerWeight = customerBase.map(() => 0.2 + rng.next() ** 3 * 4);

  // Order drafts ----------------------------------------------------------------------------
  const days: string[] = [];
  const dayWeights: number[] = [];
  for (let day = windowStart; day <= today; day = addDays(day, 1)) {
    const monthIdx = Number(day.slice(5, 7)) - 1;
    const wd = weekday(day);
    days.push(day);
    dayWeights.push(
      (MONTH_WEIGHT[monthIdx] as number) *
        (wd === 0 || wd === 6 ? WEEKEND_LIFT : 1) *
        (0.85 + rng.next() * 0.3),
    );
  }

  const makeDraft = (day: string, mode: 'natural' | 'live' | 'cancelled' = 'natural'): Draft => {
    const age = dayDiff(day, today);
    const count = rng.weightedPick([1, 2, 3, 4], ITEM_COUNT_WEIGHTS);
    const w = [...productWeight];
    const items: Draft['items'] = [];
    for (let n = 0; n < count; n++) {
      const p = rng.weightedPick(
        w.map((_, i) => i),
        w,
      );
      w[p] = 0;
      items.push({ p, qty: rng.chance(0.85) ? 1 : 2 });
    }
    const ms =
      istStartMs(day) +
      (rng.weightedPick(
        HOUR_WEIGHTS.map((_, h) => h),
        HOUR_WEIGHTS,
      ) *
        3600 +
        rng.int(0, 3599)) *
        1000;
    let status = pickStatus(rng, age);
    if (mode === 'cancelled') status = 'cancelled';
    while (mode === 'live' && status === 'cancelled') status = pickStatus(rng, age);
    let deliveredMs: number | null = null;
    if (status === 'delivered') {
      const deliveryDays = rng.int(3, Math.min(7, age));
      deliveredMs = Math.min(
        ms + deliveryDays * 86_400_000 + rng.int(0, 6 * 3600) * 1000,
        endOfToday,
      );
    }
    return {
      day,
      ms,
      customerIdx: rng.weightedPick(
        customerBase.map((_, i) => i),
        customerWeight,
      ),
      items,
      status,
      payment: rng.weightedPick(
        PAYMENT.map((p) => p[0]),
        PAYMENT.map((p) => p[1]),
      ),
      deliveredMs,
    };
  };

  let drafts: Draft[] = Array.from({ length: TARGET_ORDERS }, () =>
    makeDraft(rng.weightedPick(days, dayWeights)),
  );

  // Shape the previous two months (facts 1 and 2) -------------------------------------------
  const lastRange: DateRange = lastMonth(today);
  const prevRange: DateRange = fullMonthBeforeLast(today);
  const liveRevenue = (range: DateRange): number => {
    let sum = 0;
    for (const d of drafts)
      if (d.status !== 'cancelled' && inRange(d.day, range)) sum += draftTotal(d, price);
    return sum;
  };
  const hasHero = (d: Draft): boolean => d.items.some((it) => it.p === heroIdx);
  const productRevenueLast = (): number[] => {
    const rev = PRODUCTS.map(() => 0);
    for (const d of drafts) {
      if (d.status === 'cancelled' || !inRange(d.day, lastRange)) continue;
      for (const it of d.items)
        rev[it.p] = (rev[it.p] as number) + it.qty * (price[it.p] as number);
    }
    return rev;
  };

  // The three shaping steps nudge each other, so repeat until all of them hold at once.
  for (let round = 0; round < 12; round++) {
    for (let guard = 0; guard < 3000; guard++) {
      const rev = productRevenueLast();
      const runnerUp = Math.max(...rev.filter((_, i) => i !== heroIdx));
      if ((rev[heroIdx] as number) >= runnerUp * PLANTED.heroMinLead) break;
      const candidates = drafts.filter(
        (d) => d.status !== 'cancelled' && inRange(d.day, lastRange) && !hasHero(d),
      );
      const target = rng.pick(candidates);
      target.items[0] = { p: heroIdx, qty: 1 };
    }

    const lo = PLANTED.revenueRatioTarget - PLANTED.revenueRatioTolerance;
    const hi = PLANTED.revenueRatioTarget + PLANTED.revenueRatioTolerance;
    for (let guard = 0; guard < 3000; guard++) {
      const ratio = liveRevenue(lastRange) / liveRevenue(prevRange);
      if (ratio >= lo && ratio <= hi) break;
      if (ratio < lo) {
        const day = rng.pick(days.filter((d) => inRange(d, lastRange)));
        drafts.push(makeDraft(day, 'live'));
      } else {
        const candidates = drafts.filter(
          (d) => d.status !== 'cancelled' && inRange(d.day, lastRange) && !hasHero(d),
        );
        const victim = rng.pick(candidates);
        drafts = drafts.filter((d) => d !== victim);
      }
    }

    // Pin last month's cancelled share (fact 6) with cancelled-only changes, which leave revenue alone.
    // Brand-new cancelled orders must be older than 3 days (the newest orders are placed or shipped).
    const cancelDays = days.filter((d) => inRange(d, lastRange) && dayDiff(d, today) > 3);
    for (let guard = 0; guard < 3000; guard++) {
      const inLast = drafts.filter((d) => inRange(d.day, lastRange));
      const cancelled = inLast.filter((d) => d.status === 'cancelled');
      const wanted = Math.round(PLANTED.cancelRate * inLast.length);
      if (cancelled.length === wanted) break;
      if (cancelled.length < wanted) drafts.push(makeDraft(rng.pick(cancelDays), 'cancelled'));
      else {
        const victim = rng.pick(cancelled);
        drafts = drafts.filter((d) => d !== victim);
      }
    }

    const revs = productRevenueLast();
    const heroOk =
      (revs[heroIdx] as number) >=
      Math.max(...revs.filter((_, i) => i !== heroIdx)) * PLANTED.heroMinLead;
    const ratio = liveRevenue(lastRange) / liveRevenue(prevRange);
    const inLastNow = drafts.filter((d) => inRange(d.day, lastRange));
    const cancelOk =
      inLastNow.filter((d) => d.status === 'cancelled').length ===
      Math.round(PLANTED.cancelRate * inLastNow.length);
    if (heroOk && ratio >= lo && ratio <= hi && cancelOk) break;
    if (round === 11)
      throw new Error('Could not shape the previous months to satisfy the planted facts');
  }

  // Ids, orders and items -------------------------------------------------------------------
  drafts = drafts
    .map((d, i) => ({ d, i }))
    .sort((a, b) => a.d.ms - b.d.ms || a.i - b.i)
    .map((x) => x.d);

  const firstOrderMs = new Map<number, number>();
  const orders: OrderRow[] = [];
  const orderItems: OrderItemRow[] = [];
  const orderDay: string[] = [];
  drafts.forEach((d, i) => {
    const customer = customerBase[d.customerIdx];
    if (!customer) throw new Error('customer index out of range');
    if (!firstOrderMs.has(d.customerIdx)) firstOrderMs.set(d.customerIdx, d.ms);
    const orderId = i + 1;
    orders.push({
      id: orderId,
      customerId: d.customerIdx + 1,
      status: d.status,
      paymentMethod: d.payment,
      totalInr: draftTotal(d, price),
      city: customer.city,
      state: customer.state,
      createdAt: toIso(d.ms),
      deliveredAt: d.deliveredMs === null ? null : toIso(d.deliveredMs),
    });
    orderDay.push(d.day);
    for (const it of d.items) {
      orderItems.push({
        id: orderItems.length + 1,
        orderId,
        productId: it.p + 1,
        quantity: it.qty,
        unitPriceInr: price[it.p] as number,
      });
    }
  });

  const customers: CustomerRow[] = customerBase.map((c, i) => {
    const first = firstOrderMs.get(i);
    const createdMs =
      first !== undefined
        ? first - rng.int(0, 90) * 86_400_000 - rng.int(0, 86_399) * 1000
        : istStartMs(windowStart) + rng.int(0, dayDiff(windowStart, today)) * 86_400_000;
    return { id: i + 1, ...c, createdAt: toIso(createdMs) };
  });

  // Returns (facts 4 and 5, and the overall rate) -------------------------------------------
  const itemsByOrder = new Map<number, OrderItemRow[]>();
  for (const it of orderItems) {
    const list = itemsByOrder.get(it.orderId);
    if (list) list.push(it);
    else itemsByOrder.set(it.orderId, [it]);
  }
  const categoryOfProduct = (productId: number): (typeof CATEGORIES)[number] =>
    PRODUCTS[productId - 1]?.category as (typeof CATEGORIES)[number];

  const monthKeys = new Map<string, number[]>(); // YYYY-MM -> delivered order indexes
  orders.forEach((o, i) => {
    if (o.status !== 'delivered') return;
    const key = (orderDay[i] as string).slice(0, 7);
    const list = monthKeys.get(key);
    if (list) list.push(i);
    else monthKeys.set(key, [i]);
  });

  const lastKey = lastRange.from.slice(0, 7);
  const prevKey = prevRange.from.slice(0, 7);
  const returns: ReturnRow[] = [];
  const latestDelivery = endOfToday - 86_400_000;

  for (const [key, delivered] of [...monthKeys.entries()].sort()) {
    const rate =
      key === lastKey
        ? PLANTED.returnRate.lastMonth
        : key === prevKey
          ? PLANTED.returnRate.monthBefore
          : PLANTED.returnRate.other;
    const wanted = Math.round(rate * delivered.length);
    // Weighted sampling without replacement: sort by u^(1/w), keep one item per order.
    const keyed: { orderIdx: number; item: OrderItemRow; sortKey: number }[] = [];
    for (const orderIdx of delivered) {
      const order = orders[orderIdx] as OrderRow;
      if (new Date(order.deliveredAt as string).getTime() > latestDelivery) continue;
      for (const item of itemsByOrder.get(order.id) ?? []) {
        const category = categoryOfProduct(item.productId);
        let w = PLANTED.categoryReturnWeight[category];
        if (key === lastKey && category === 'Kurtas') w *= PLANTED.kurtaReturnWeightLastMonth;
        keyed.push({ orderIdx, item, sortKey: Math.log(Math.max(rng.next(), 1e-12)) / w });
      }
    }
    keyed.sort((x, y) => y.sortKey - x.sortKey);
    const usedOrders = new Set<number>();
    const chosen: typeof keyed = [];
    for (const k of keyed) {
      if (chosen.length >= wanted) break;
      if (usedOrders.has(k.orderIdx)) continue;
      usedOrders.add(k.orderIdx);
      chosen.push(k);
    }

    // Reasons: per-category weights, then pin the Kurta size_issue share exactly.
    const kurtaShare =
      key === lastKey ? PLANTED.kurtaSizeIssueShare.lastMonth : PLANTED.kurtaSizeIssueShare.other;
    const reasonFor = (
      category: (typeof CATEGORIES)[number],
      exceptSize: boolean,
    ): ReturnReason => {
      const weights = [...PLANTED.reasonWeights[category]];
      if (exceptSize) weights[0] = 0;
      return rng.weightedPick(RETURN_REASONS, weights);
    };
    const kurtaChosen = chosen.filter((c) => categoryOfProduct(c.item.productId) === 'Kurtas');
    const sizeSet = new Set(
      rng.shuffle(kurtaChosen).slice(0, Math.round(kurtaShare * kurtaChosen.length)),
    );

    for (const c of chosen) {
      const order = orders[c.orderIdx] as OrderRow;
      const category = categoryOfProduct(c.item.productId);
      const reason: ReturnReason =
        category === 'Kurtas'
          ? sizeSet.has(c)
            ? 'size_issue'
            : reasonFor(category, true)
          : reasonFor(category, false);
      const itemValue = c.item.quantity * c.item.unitPriceInr;
      const refund = rng.chance(0.8)
        ? itemValue
        : Math.max(1, Math.floor(itemValue * rng.pick([0.5, 0.75, 0.9])));
      const delivered = new Date(order.deliveredAt as string).getTime();
      const createdMs = Math.min(
        delivered +
          rng.int(RETURN_MIN_DAYS, RETURN_MAX_DAYS) * 86_400_000 +
          rng.int(0, 86_399) * 1000,
        endOfToday,
      );
      const recent = endOfToday - createdMs < RECENT_DAYS * 86_400_000;
      const status = recent
        ? rng.weightedPick(
            ['requested', 'approved', 'refunded', 'rejected'] as const,
            [40, 25, 25, 10],
          )
        : rng.weightedPick(['refunded', 'rejected', 'approved'] as const, [80, 15, 5]);
      returns.push({
        id: 0,
        orderId: order.id,
        orderItemId: c.item.id,
        reason,
        refundInr: refund,
        status,
        createdAt: toIso(createdMs),
      });
    }
  }
  returns.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.orderId - b.orderId);
  returns.forEach((r, i) => {
    r.id = i + 1;
  });

  return { today, categories, products, customers, orders, orderItems, returns };
}
