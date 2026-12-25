import type { Expense, Product, UnitType } from '../types';
import { diffDaysInclusive, parseISODate } from './date';

export interface NormalizedUnit {
  baseQty: number;
  baseUnit: 'g' | 'ml' | 'pcs';
}

export function normalizeQuantity(quantity: number, unit: UnitType): NormalizedUnit {
  if (unit === 'kg') return { baseQty: quantity * 1000, baseUnit: 'g' };
  if (unit === 'L') return { baseQty: quantity * 1000, baseUnit: 'ml' };
  if (unit === 'g') return { baseQty: quantity, baseUnit: 'g' };
  if (unit === 'ml') return { baseQty: quantity, baseUnit: 'ml' };
  return { baseQty: quantity, baseUnit: 'pcs' };
}

export function getPricePerBaseUnit(
  price: number,
  quantity?: number,
  unit?: UnitType
): { rate: number; baseUnit: 'g' | 'ml' | 'pcs' } | null {
  if (!quantity || quantity <= 0 || !unit || price <= 0) return null;
  const { baseQty, baseUnit } = normalizeQuantity(quantity, unit);
  if (baseQty <= 0) return null;
  return { rate: price / baseQty, baseUnit };
}

export function formatUnitRate(rate: number, baseUnit: 'g' | 'ml' | 'pcs'): string {
  if (rate >= 10) return `₹${rate.toFixed(1)}/${baseUnit}`;
  return `₹${rate.toFixed(2)}/${baseUnit}`;
}

export function formatQuantityBadge(quantity?: number, unit?: UnitType): string | null {
  if (!quantity || quantity <= 0 || !unit) return null;
  const cleanQty = Number.isInteger(quantity) ? String(quantity) : quantity.toFixed(1);
  return `${cleanQty}${unit}`;
}

export interface UnitComparison {
  rateLabel: string;
  diffPercent: number | null; // negative = cheaper, positive = pricier
  isCheaper: boolean;
}

/**
 * Compares the currently entered price/quantity/unit against the most recent
 * past expense with the same normalized product name and compatible base unit.
 */
export function compareWithLastPurchase(
  name: string,
  price: number,
  quantity: number,
  unit: UnitType,
  allExpenses: Expense[]
): UnitComparison | null {
  const current = getPricePerBaseUnit(price, quantity, unit);
  if (!current) return null;

  const rateLabel = formatUnitRate(current.rate, current.baseUnit);
  const key = name.trim().toLowerCase();
  if (!key) {
    return { rateLabel, diffPercent: null, isCheaper: false };
  }

  const prevMatches = allExpenses
    .filter(
      (e) =>
        e.name.trim().toLowerCase() === key &&
        e.quantity &&
        e.quantity > 0 &&
        e.unit
    )
    .sort((a, b) => b.createdAt - a.createdAt);

  for (const prev of prevMatches) {
    const prevRate = getPricePerBaseUnit(prev.amount, prev.quantity, prev.unit);
    if (!prevRate || prevRate.baseUnit !== current.baseUnit) continue;

    const rawPct = ((current.rate - prevRate.rate) / prevRate.rate) * 100;
    const rounded = Math.round(Math.abs(rawPct));
    if (rounded < 1) {
      return { rateLabel, diffPercent: 0, isCheaper: false };
    }
    return {
      rateLabel,
      diffPercent: rounded,
      isCheaper: rawPct < 0,
    };
  }

  return { rateLabel, diffPercent: null, isCheaper: false };
}

/**
 * Computes effective active usage days for a product, subtracting
 * accumulated pausedDays and any ongoing pause duration.
 */
export function getEffectiveUsageDays(product: Product, todayISO: string): number {
  if (product.status === 'unopened') return 0;
  if (product.status === 'finished') {
    if (product.totalDays && product.totalDays > 0) return product.totalDays;
    const startRef = product.startedDate || product.boughtDate;
    const raw = diffDaysInclusive(startRef, product.finishedDate || todayISO);
    return Math.max(1, raw - (product.pausedDays ?? 0));
  }

  const startRef = product.startedDate || product.boughtDate;
  const elapsed = diffDaysInclusive(startRef, todayISO);
  let pausedTotal = product.pausedDays ?? 0;

  if (product.status === 'paused' && product.lastPausedAt) {
    const s = parseISODate(product.lastPausedAt);
    const e = parseISODate(todayISO);
    const ongoing = Math.max(0, Math.round((e.getTime() - s.getTime()) / (1000 * 60 * 60 * 24)));
    pausedTotal += ongoing;
  }

  return Math.max(1, elapsed - pausedTotal);
}

/**
 * Computes average completed lifespan (in days) per normalized product name.
 */
export function getAverageLifespanMap(products: Product[]): Map<string, number> {
  const buckets = new Map<string, number[]>();

  for (const p of products) {
    if (p.status !== 'finished') continue;
    const days = p.totalDays ?? getEffectiveUsageDays(p, p.finishedDate || p.boughtDate);
    if (days <= 0) continue;
    const key = p.name.trim().toLowerCase();
    const list = buckets.get(key) ?? [];
    list.push(days);
    buckets.set(key, list);
  }

  const result = new Map<string, number>();
  for (const [key, list] of buckets.entries()) {
    const avg = list.reduce((s, d) => s + d, 0) / list.length;
    result.set(key, Math.round(avg));
  }
  return result;
}
