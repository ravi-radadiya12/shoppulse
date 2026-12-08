import type { Paginated } from '@shoppulse/shared';
import { LIMITS } from '../config/limits.js';
import { ValidationError } from '../errors.js';

export interface PageArgs {
  page: number;
  pageSize: number;
}

// [FLOW 4.11.6] shared pagination: validates page/pageSize (max from config/limits.ts) and returns LIMIT/OFFSET -> back to orderService:list (4.11.4); paginate() at the bottom builds the response envelope (4.11.6a)
/** Validates page arguments and returns the SQL LIMIT/OFFSET values. */
export function pageBounds({ page, pageSize }: PageArgs): { limit: number; offset: number } {
  if (!Number.isInteger(page) || page < 1) throw new ValidationError('page must be at least 1.');
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > LIMITS.maxPageSize) {
    throw new ValidationError(`pageSize must be between 1 and ${LIMITS.maxPageSize}.`);
  }
  return { limit: pageSize, offset: (page - 1) * pageSize };
}

export function paginate<T>(items: T[], args: PageArgs, totalCount: number): Paginated<T> {
  return { items, page: args.page, pageSize: args.pageSize, totalCount };
}

/** Numeric columns arrive from pg as strings. */
export const num = (value: string | number | null | undefined): number => Number(value ?? 0);

/** Fractional change from `previous` to `value`; null when `previous` is 0. */
export function changeFraction(value: number, previous: number): number | null {
  return previous === 0 ? null : (value - previous) / previous;
}

/** Postgres time zone used for every date bucket (plan §6.4). */
export const TIME_ZONE = 'Asia/Kolkata';
