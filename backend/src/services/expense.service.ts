import { pool, DbRow, DbResult } from '../config/db';
import { Errors } from '../utils/errors';
import { buildPaginated, PaginationParams } from '../utils/pagination';
import { round2 } from '../utils/dates';

export async function listExpenses(
  params: PaginationParams,
  filters: { category?: string; from?: string; to?: string },
) {
  const where: string[] = [];
  const args: unknown[] = [];

  if (params.search) {
    where.push('(e.category LIKE ? OR e.description LIKE ?)');
    args.push(`%${params.search}%`, `%${params.search}%`);
  }
  if (filters.category) {
    where.push('e.category = ?');
    args.push(filters.category);
  }
  if (filters.from) {
    where.push('e.expense_date >= ?');
    args.push(filters.from);
  }
  if (filters.to) {
    where.push('e.expense_date <= ?');
    args.push(filters.to);
  }
  const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

  const [countRows] = await pool.query<DbRow[]>(
    `SELECT COUNT(*) AS total, COALESCE(SUM(e.amount), 0) AS total_amount
     FROM expenses e ${whereSql}`,
    args,
  );
  const total = Number(countRows[0].total);
  const totalAmount = round2(Number(countRows[0].total_amount ?? 0));

  const [rows] = await pool.query<DbRow[]>(
    `SELECT e.expense_id, e.expense_date, e.category, e.amount, e.description,
            u.full_name AS created_by_name, e.created_at
     FROM expenses e
     LEFT JOIN users u ON u.user_id = e.created_by
     ${whereSql}
     ORDER BY ${params.sortBy} ${params.sortDir}
     LIMIT ? OFFSET ?`,
    [...args, params.limit, params.offset],
  );

  return {
    ...buildPaginated(rows, total, params.page, params.limit),
    totalAmount,
  };
}

export async function createExpense(
  input: { expense_date: string; category: string; amount: number; description?: string | null },
  actorId: number,
) {
  const [res] = await pool.execute<DbResult>(
    `INSERT INTO expenses (expense_date, category, amount, description, created_by)
     VALUES (?, ?, ?, ?, ?)`,
    [
      input.expense_date,
      input.category.trim(),
      round2(input.amount),
      input.description?.trim() || null,
      actorId,
    ],
  );
  const [rows] = await pool.query<DbRow[]>('SELECT * FROM expenses WHERE expense_id = ?', [
    res.insertId,
  ]);
  return rows[0];
}

export async function updateExpense(
  expenseId: number,
  input: { expense_date?: string; category?: string; amount?: number; description?: string | null },
) {
  const [existing] = await pool.query<DbRow[]>('SELECT * FROM expenses WHERE expense_id = ?', [
    expenseId,
  ]);
  if (!existing[0]) throw Errors.notFound('Expense not found');

  const updates: string[] = [];
  const args: Array<string | number | boolean | null> = [];
  if (input.expense_date !== undefined) {
    updates.push('expense_date = ?');
    args.push(input.expense_date);
  }
  if (input.category !== undefined) {
    updates.push('category = ?');
    args.push(input.category.trim());
  }
  if (input.amount !== undefined) {
    updates.push('amount = ?');
    args.push(round2(input.amount));
  }
  if (input.description !== undefined) {
    updates.push('description = ?');
    args.push(input.description?.trim() || null);
  }

  if (updates.length > 0) {
    await pool.execute(`UPDATE expenses SET ${updates.join(', ')} WHERE expense_id = ?`, [
      ...args,
      expenseId,
    ]);
  }
  const [rows] = await pool.query<DbRow[]>('SELECT * FROM expenses WHERE expense_id = ?', [
    expenseId,
  ]);
  return rows[0];
}

export async function deleteExpense(expenseId: number) {
  const [res] = await pool.execute<DbResult>('DELETE FROM expenses WHERE expense_id = ?', [
    expenseId,
  ]);
  if (res.affectedRows === 0) throw Errors.notFound('Expense not found');
}
