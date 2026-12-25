/**
 * Returns local date string in YYYY-MM-DD format.
 */
export function toISODate(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Parses YYYY-MM-DD safely in local timezone (no UTC shift).
 */
export function parseISODate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

/**
 * Adds (or subtracts) calendar days to a YYYY-MM-DD string.
 */
export function addDays(iso: string, days: number): string {
  const date = parseISODate(iso);
  date.setDate(date.getDate() + days);
  return toISODate(date);
}

/**
 * Calculates inclusive day difference between two ISO dates.
 * Same day = 1 day.
 */
export function diffDaysInclusive(startISO: string, endISO: string): number {
  const s = parseISODate(startISO);
  const e = parseISODate(endISO);
  const msPerDay = 1000 * 60 * 60 * 24;
  const raw = Math.round((e.getTime() - s.getTime()) / msPerDay);
  return Math.max(1, raw + 1);
}

/**
 * Formats YYYY-MM-DD as "Fri, Dec 25".
 */
export function formatHeaderDate(iso: string): string {
  const d = parseISODate(iso);
  return d.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

/**
 * Formats YYYY-MM-DD as "Dec 25".
 */
export function formatShortDate(iso: string): string {
  const d = parseISODate(iso);
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
}

/**
 * Formats YYYY-MM-DD as "Dec 25, 2026".
 */
export function formatMediumDate(iso: string): string {
  const d = parseISODate(iso);
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

/**
 * Formats a Date as "December 2026" or "Dec 2026".
 */
export function formatMonthYear(date: Date, style: 'long' | 'short' = 'long'): string {
  return date.toLocaleDateString('en-US', {
    month: style,
    year: 'numeric',
  });
}

/**
 * Returns start (Monday) and end (Sunday) ISO dates for the week containing `date`.
 */
export function getWeekBounds(date: Date): { start: string; end: string } {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = d.getDay(); // 0 = Sun, 1 = Mon...
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const monday = new Date(d);
  monday.setDate(d.getDate() + diffToMonday);
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  return {
    start: toISODate(monday),
    end: toISODate(sunday),
  };
}

/**
 * Formats week range label like "Dec 21 – Dec 27".
 */
export function formatWeekRange(startISO: string, endISO: string): string {
  const s = parseISODate(startISO);
  const e = parseISODate(endISO);
  const sLabel = s.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const eLabel =
    s.getMonth() === e.getMonth()
      ? String(e.getDate())
      : e.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  return `${sLabel} – ${eLabel}`;
}

/**
 * Returns start and end ISO dates for the month of `date`.
 */
export function getMonthBounds(date: Date): { start: string; end: string; daysInMonth: number } {
  const y = date.getFullYear();
  const m = date.getMonth();
  const first = new Date(y, m, 1);
  const last = new Date(y, m + 1, 0);
  return {
    start: toISODate(first),
    end: toISODate(last),
    daysInMonth: last.getDate(),
  };
}

/**
 * Returns start and end ISO dates for the year of `date`.
 */
export function getYearBounds(date: Date): { start: string; end: string } {
  const y = date.getFullYear();
  return {
    start: `${y}-01-01`,
    end: `${y}-12-31`,
  };
}
