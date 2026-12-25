/**
 * Formats currency in Indian numbering system with ₹ symbol.
 */
export function formatINR(amount: number, showDecimals = false): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: showDecimals ? 1 : 0,
    maximumFractionDigits: showDecimals ? 2 : 0,
  }).format(showDecimals ? safe : Math.round(safe));
  return `₹${formatted}`;
}

/**
 * Formats cost per day nicely, e.g. "₹12.5/day" or "₹10.70/day".
 */
export function formatCostPerDay(cost: number): string {
  const safe = Number.isFinite(cost) ? cost : 0;
  if (safe >= 100) return `₹${Math.round(safe)}/day`;
  return `₹${safe.toFixed(1)}/day`;
}

/**
 * Safely parses numeric input string (strips commas, currency symbol, spaces).
 */
export function parseAmount(raw: string): number {
  const cleaned = raw.replace(/[^0-9.]/g, '');
  const val = parseFloat(cleaned);
  return Number.isFinite(val) ? val : 0;
}
