import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Format money in PKR: Rs 12,500 (or decimals when needed). */
export function formatPKR(value: number | string | null | undefined): string {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) return 'Rs 0';
  const hasDecimals = Math.abs(num % 1) > 0.004;
  const formatted = Math.abs(num).toLocaleString('en-PK', {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  });
  return num < 0 ? `-Rs ${formatted}` : `Rs ${formatted}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Format YYYY-MM-DD or ISO timestamp as DD-MMM-YYYY (e.g. 21-Dec-2026). */
export function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  const datePart = String(value).slice(0, 10);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(datePart);
  if (!match) return String(value);
  const [, y, m, d] = match;
  return `${d}-${MONTHS[Number(m) - 1] ?? m}-${y}`;
}

/** Format YYYY-MM or YYYY-MM-01 as MMM-YYYY (e.g. Dec-2026). */
export function formatMonth(value: string | null | undefined): string {
  if (!value) return '—';
  const match = /^(\d{4})-(\d{2})/.exec(String(value));
  if (!match) return String(value);
  return `${MONTHS[Number(match[2]) - 1] ?? match[2]}-${match[1]}`;
}

/** Format quantity cleanly (strips trailing zeros). */
export function formatQty(value: number | string | null | undefined): string {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) return '0';
  return Number.isInteger(num) ? String(num) : num.toFixed(3).replace(/\.?0+$/, '');
}

/** Today as local YYYY-MM-DD. */
export function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Current month as YYYY-MM. */
export function currentMonthIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}
