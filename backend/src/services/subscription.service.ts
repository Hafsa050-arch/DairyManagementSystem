import { pool, withTransaction, DbRow, DbResult } from '../config/db';
import { Errors } from '../utils/errors';
import { buildPaginated, PaginationParams } from '../utils/pagination';
import { toDateStr } from '../utils/dates';

export async function listSubscriptions(
  params: PaginationParams,
  filters: { status?: string; customerId?: number },
) {
  const where: string[] = [];
  const args: unknown[] = [];

  if (params.search) {
    where.push('(c.full_name LIKE ? OR c.phone LIKE ? OR pl.plan_name LIKE ?)');
    args.push(`%${params.search}%`, `%${params.search}%`, `%${params.search}%`);
  }
  if (filters.status) {
    where.push('s.status = ?');
    args.push(filters.status);
  }
  if (filters.customerId) {
    where.push('s.customer_id = ?');
    args.push(filters.customerId);
  }
  const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

  const [countRows] = await pool.query<DbRow[]>(
    `SELECT COUNT(*) AS total
     FROM subscriptions s
     JOIN customers c ON c.customer_id = s.customer_id
     JOIN plans pl ON pl.plan_id = s.plan_id
     ${whereSql}`,
    args,
  );
  const total = Number(countRows[0].total);

  const [rows] = await pool.query<DbRow[]>(
    `SELECT s.subscription_id, s.customer_id, c.full_name AS customer_name, c.phone AS customer_phone,
            c.status AS customer_status, s.plan_id, pl.plan_name, pl.delivery_charge,
            s.start_date, s.end_date, s.status, s.created_at
     FROM subscriptions s
     JOIN customers c ON c.customer_id = s.customer_id
     JOIN plans pl ON pl.plan_id = s.plan_id
     ${whereSql}
     ORDER BY ${params.sortBy} ${params.sortDir}
     LIMIT ? OFFSET ?`,
    [...args, params.limit, params.offset],
  );

  return buildPaginated(rows, total, params.page, params.limit);
}

/**
 * Business Rules enforced:
 * 1. Only ACTIVE customers can receive a subscription.
 * 2. A customer can have only ONE ACTIVE subscription at a time (also enforced by DB unique index).
 * 3. end_date must be NULL or >= start_date.
 */
export async function createSubscription(input: {
  customer_id: number;
  plan_id: number;
  start_date: string;
  end_date?: string | null;
}) {
  return withTransaction(async (conn) => {
    const [custRows] = await conn.query<DbRow[]>(
      'SELECT customer_id, full_name, status FROM customers WHERE customer_id = ? FOR UPDATE',
      [input.customer_id],
    );
    const customer = custRows[0];
    if (!customer) throw Errors.notFound('Customer not found');
    if (customer.status !== 'ACTIVE') {
      throw Errors.badRequest(
        `Cannot create subscription for ${customer.full_name} because their account status is ${customer.status}. Only ACTIVE customers can subscribe.`,
      );
    }

    const [planRows] = await conn.query<DbRow[]>(
      'SELECT plan_id FROM plans WHERE plan_id = ?',
      [input.plan_id],
    );
    if (!planRows[0]) throw Errors.notFound('Plan not found');

    if (input.end_date && input.end_date < input.start_date) {
      throw Errors.badRequest('End date cannot be earlier than start date');
    }

    const [activeRows] = await conn.query<DbRow[]>(
      `SELECT subscription_id FROM subscriptions WHERE customer_id = ? AND status = 'ACTIVE'`,
      [input.customer_id],
    );
    if (activeRows[0]) {
      throw Errors.conflict(
        `${customer.full_name} already has an ACTIVE subscription (#${activeRows[0].subscription_id}). Pause or cancel it first.`,
      );
    }

    const [res] = await conn.execute<DbResult>(
      `INSERT INTO subscriptions (customer_id, plan_id, start_date, end_date, status)
       VALUES (?, ?, ?, ?, 'ACTIVE')`,
      [input.customer_id, input.plan_id, input.start_date, input.end_date ?? null],
    );

    const [rows] = await conn.query<DbRow[]>(
      `SELECT s.*, c.full_name AS customer_name, pl.plan_name, pl.delivery_charge
       FROM subscriptions s
       JOIN customers c ON c.customer_id = s.customer_id
       JOIN plans pl ON pl.plan_id = s.plan_id
       WHERE s.subscription_id = ?`,
      [res.insertId],
    );
    return rows[0];
  });
}

export async function updateSubscriptionStatus(
  subscriptionId: number,
  newStatus: 'ACTIVE' | 'PAUSED' | 'CANCELLED',
) {
  return withTransaction(async (conn) => {
    const [rows] = await conn.query<DbRow[]>(
      `SELECT s.*, c.status AS customer_status, c.full_name
       FROM subscriptions s
       JOIN customers c ON c.customer_id = s.customer_id
       WHERE s.subscription_id = ? FOR UPDATE`,
      [subscriptionId],
    );
    const sub = rows[0];
    if (!sub) throw Errors.notFound('Subscription not found');

    if (sub.status === 'CANCELLED') {
      throw Errors.badRequest('Cancelled subscriptions cannot be modified.');
    }

    if (newStatus === 'ACTIVE') {
      if (sub.customer_status !== 'ACTIVE') {
        throw Errors.badRequest(
          `Cannot resume subscription for ${sub.full_name} because customer is ${sub.customer_status}.`,
        );
      }
      const [other] = await conn.query<DbRow[]>(
        `SELECT subscription_id FROM subscriptions
         WHERE customer_id = ? AND status = 'ACTIVE' AND subscription_id != ?`,
        [sub.customer_id, subscriptionId],
      );
      if (other[0]) {
        throw Errors.conflict('Customer already has another ACTIVE subscription.');
      }
    }

    const endDate = newStatus === 'CANCELLED' ? sub.end_date ?? toDateStr(new Date()) : sub.end_date;
    await conn.execute(
      'UPDATE subscriptions SET status = ?, end_date = ? WHERE subscription_id = ?',
      [newStatus, endDate, subscriptionId],
    );

    const [updated] = await conn.query<DbRow[]>(
      `SELECT s.*, c.full_name AS customer_name, pl.plan_name, pl.delivery_charge
       FROM subscriptions s
       JOIN customers c ON c.customer_id = s.customer_id
       JOIN plans pl ON pl.plan_id = s.plan_id
       WHERE s.subscription_id = ?`,
      [subscriptionId],
    );
    return updated[0];
  });
}
