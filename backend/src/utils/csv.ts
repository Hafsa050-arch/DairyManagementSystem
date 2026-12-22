import { Response } from 'express';

function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function toCsv(
  rows: Record<string, unknown>[],
  columns?: { key: string; label: string }[],
): string {
  if (rows.length === 0 && !columns) return '';
  const cols =
    columns ?? Object.keys(rows[0] ?? {}).map((key) => ({ key, label: key }));
  const header = cols.map((c) => escapeCsvCell(c.label)).join(',');
  const lines = rows.map((row) => cols.map((c) => escapeCsvCell(row[c.key])).join(','));
  return [header, ...lines].join('\r\n');
}

export function sendCsv(
  res: Response,
  filename: string,
  rows: Record<string, unknown>[],
  columns?: { key: string; label: string }[],
): void {
  const csv = toCsv(rows, columns);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(csv);
}
