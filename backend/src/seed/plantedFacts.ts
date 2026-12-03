import type { CategoryName } from './catalog.js';

/** Configuration for planted facts 1–6 (plan §7.4). Fact 7 lives in the knowledge documents (S12). */
export const PLANTED = Object.freeze({
  /** Fact 1: the top product by revenue last month. */
  heroProduct: 'Indigo Block-Print Kurta',
  /** Popularity multiplier for the hero, and the lead it must have over the runner-up last month. */
  heroWeight: 6,
  heroMinLead: 1.4,

  /** Fact 2: last month's revenue as a multiple of the month before (accepted band 1.18 to 1.22). */
  revenueRatioTarget: 1.2,
  revenueRatioTolerance: 0.005,

  /** Fact 3: exactly 7 active products at or below reorder level, 2 at zero stock. */
  zeroStock: ['Kanjivaram Silk Saree', 'Georgette Party Dress'],
  lowStock: [
    'Chikankari Georgette Kurta',
    'Cotton Everyday Tee',
    'Satin Slip Dress',
    'Brass Bangle Set',
    'Tussar Silk Saree',
  ],
  /** Discontinued products with no stock. They must not count as low stock. */
  inactive: ['Rayon Skater Dress', 'Printed Cotton Scarf'],

  /** Fact 4 and fact 6: return rates (returns / delivered orders) per order month, and cancellations. */
  returnRate: { lastMonth: 0.11, monthBefore: 0.07, other: 0.085 },
  kurtaSizeIssueShare: { lastMonth: 0.45, other: 0.18 },
  /** Kurtas return more often last month (the size problem). */
  kurtaReturnWeightLastMonth: 3,
  cancelRate: 0.07,

  /** Fact 5: Dresses return most, mostly for defects. Relative return propensity per category. */
  categoryReturnWeight: {
    Kurtas: 1,
    Sarees: 0.5,
    Dresses: 2.4,
    Tops: 1,
    Accessories: 0.4,
  } satisfies Record<CategoryName, number>,
  /** Reason weights per category: size_issue, defect, not_as_described, changed_mind, late_delivery. */
  reasonWeights: {
    Kurtas: [18, 15, 20, 35, 12],
    Sarees: [8, 20, 25, 35, 12],
    Dresses: [10, 60, 12, 12, 6],
    Tops: [25, 18, 15, 32, 10],
    Accessories: [3, 25, 22, 40, 10],
  } satisfies Record<CategoryName, number[]>,
});

export const RETURN_REASONS = [
  'size_issue',
  'defect',
  'not_as_described',
  'changed_mind',
  'late_delivery',
] as const;
export type ReturnReason = (typeof RETURN_REASONS)[number];
