import { pool, withTransaction, DbRow, DbResult } from '../config/db';
import { Errors } from '../utils/errors';
import { buildPaginated, PaginationParams } from '../utils/pagination';
import { round2, toDateStr } from '../utils/dates';
import { logAudit } from '../utils/audit';

export async function listPayments(
  params: PaginationParams,
  filters: { billId?: number; customerId?: number; method?: string; from?: string; to?: string },
) {
  const where: string[] = [];
  const args: unknown[] = [];

  if (params.search) {
    where.push('(c.full_name LIKE ? OR c.phone LIKE ?)');
    args.push(`%${params.search}%`, `%${params.search}%`);
  }
  if (filters.billId) {
    where.push('py.bill_id = ?');
    args.push(filters.billId);
  }
  if (filters.customerId) {
    where.push('b.customer_id = ?');
    args.push(filters.customerId);
  }
  if (filters.method) {
    where.push('py.method = ?');
    args.push(filters.method);
  }
  if (filters.from) {
    where.push('py.payment_date >= ?');
    args.push(filters.from);
  }
  if (filters.to) {
    where.push('py.payment_date <= ?');
    args.push(filters.to);
  }
  const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

  const [countRows] = await pool.query<DbRow[]>(
    `SELECT COUNT(*) AS total
     FROM payments py
     JOIN bills b ON b.bill_id = py.bill_id
     JOIN customers c ON c.customer_id = b.customer_id
     ${whereSql}`,
    args,
  );
  const total = Number(countRows[0].total);

  const [rows] = await pool.query<DbRow[]>(
    `SELECT py.payment_id, py.bill_id, b.bill_month, b.customer_id,
            c.full_name AS customer_name, py.payment_date, py.amount, py.method,
            u.full_name AS recorded_by_name, py.created_at
     FROM payments py
     JOIN bills b ON b.bill_id = py.bill_id
     JOIN customers c ON c.customer_id = b.customer_id
     LEFT JOIN users u ON u.user_id = py.recorded_by
     ${whereSql}
     ORDER BY ${params.sortBy} ${params.sortDir}
     LIMIT ? OFFSET ?`,
    [...args, params.limit, params.offset],
  );

  return buildPaginated(rows, total, params.page, params.limit);
}

/**
 * Record a full or partial payment against a bill inside a DB transaction.
 * Business Rules:
 * - amount must be > 0 and <= remaining bill balance (overpayment rejected).
 * - Updates bill.paid_amount and bill.status (UNPAID if 0, PARTIAL if < total, PAID if == total).
 * - Logs audit entry.
 */
export async function recordPayment(
  input: {
    bill_id: number;
    amount: number;
    method: 'CASH' | 'CARD' | 'MOBILE' | 'BANK';
    payment_date?: string;
  },
  actorId: number,
) {
  return withTransaction(async (conn) => {
    const [billRows] = await conn.query<DbRow[]>(
      'SELECT * FROM bills WHERE bill_id = ? FOR UPDATE',
      [input.bill_id],
    );
    const bill = billRows[0];
    if (!bill) throw Errors.notFound('Bill not found');

    const totalAmount = round2(Number(bill.total_amount));
    const paidSoFar = round2(Number(bill.paid_amount));
    const balance = round2(totalAmount - paidSoFar);
    const amount = round2(input.amount);

    if (balance <= 0) {
      throw Errors.badRequest('This bill is already fully paid.');
    }
    if (amount <= 0) {
      throw Errors.badRequest('Payment amount must be greater than zero.');
    }
    if (amount > balance) {
      throw Errors.badRequest(
        `Payment amount (Rs ${amount}) exceeds remaining balance (Rs ${balance}).`,
      );
    }

    const paymentDate = input.payment_date ?? toDateStr(new Date());
    const [pRes] = await conn.execute<DbResult>(
      `INSERT INTO payments (bill_id, payment_date, amount, method, recorded_by)
       VALUES (?, ?, ?, ?, ?)`,
      [input.bill_id, paymentDate, amount, input.method, actorId],
    );

    const newPaid = round2(paidSoFar + amount);
    const newStatus: 'UNPAID' | 'PARTIAL' | 'PAID' =
      newPaid <= 0 ? 'UNPAID' : newPaid >= totalAmount ? 'PAID' : 'PARTIAL';

    await conn.execute(
      'UPDATE bills SET paid_amount = ?, status = ? WHERE bill_id = ?',
      [newPaid, newStatus, input.bill_id],
    );

    await logAudit(conn, {
      userId: actorId,
      action: 'PAYMENT_RECORDED',
      entityType: 'PAYMENT',
      entityId: pRes.insertId,
      details: {
        bill_id: input.bill_id,
        amount,
        method: input.method,
        new_paid_amount: newPaid,
        new_status: newStatus,
      },
    });

    return {
      payment_id: pRes.insertId,
      bill_id: input.bill_id,
      payment_date: paymentDate,
      amount,
      method: input.method,
      bill_total: totalAmount,
      bill_paid_amount: newPaid,
      bill_balance: round2(totalAmount - newPaid),
      bill_status: newStatus,
    };
  });
}
