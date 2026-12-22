/** Return local YYYY-MM-DD string. */
export function toDateStr(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Add deltaDays to a YYYY-MM-DD date string or Date object and return YYYY-MM-DD. */
export function addDays(input: string | Date, deltaDays: number): string {
  const base =
    typeof input === 'string'
      ? new Date(`${input.slice(0, 10)}T00:00:00`)
      : new Date(input.getFullYear(), input.getMonth(), input.getDate());
  base.setDate(base.getDate() + deltaDays);
  return toDateStr(base);
}

/** Normalize YYYY-MM or YYYY-MM-DD to the first day of that month (YYYY-MM-01). */
export function toMonthStart(input: string): string {
  const cleaned = input.trim();
  const match = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(cleaned);
  if (!match) {
    throw new Error('Invalid month format. Expected YYYY-MM or YYYY-MM-DD');
  }
  const month = Number(match[2]);
  if (month < 1 || month > 12) {
    throw new Error('Month must be between 01 and 12');
  }
  return `${match[1]}-${match[2]}-01`;
}

/** Return the last day of the month for a given YYYY-MM-01 date string. */
export function toMonthEnd(monthStart: string): string {
  const [y, m] = monthStart.slice(0, 7).split('-').map(Number);
  const last = new Date(y, m, 0);
  return toDateStr(last);
}

/** Add deltaMonths to a YYYY-MM-01 date string and return YYYY-MM-01. */
export function addMonths(monthStart: string, deltaMonths: number): string {
  const [y, m] = monthStart.slice(0, 7).split('-').map(Number);
  const d = new Date(y, m - 1 + deltaMonths, 1);
  return toDateStr(d);
}

/** Round money values strictly to 2 decimal places. */
export function round2(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

/** Round quantities strictly to 3 decimal places. */
export function round3(val: number): number {
  return Math.round((val + Number.EPSILON) * 1000) / 1000;
}
