import { pool, DbRow, DbResult } from '../config/db';
import { Errors } from '../utils/errors';
import { buildPaginated, PaginationParams } from '../utils/pagination';
import { round2 } from '../utils/dates';

export async function listCustomers(
  params: PaginationParams,
  filters: { status?: string; customerType?: string },
) {
  const where: string[] = [];
  const args: unknown[] = [];

  if (params.search) {
    where.push('(c.full_name LIKE ? OR c.phone LIKE ? OR c.address LIKE ?)');
    args.push(`%${params.search}%`, `%${params.search}%`, `%${params.search}%`);
  }
  if (filters.status) {
    where.push('c.status = ?');
    args.push(filters.status);
  }
  if (filters.customerType) {
    where.push('c.customer_type = ?');
    args.push(filters.customerType);
  }
  const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

  const [countRows] = await pool.query<DbRow[]>(
    `SELECT COUNT(*) AS total FROM customers c ${whereSql}`,
    args,
  );
  const total = Number(countRows[0].total);

  const [rows] = await pool.query<DbRow[]>(
    `SELECT c.customer_id, c.full_name, c.phone, c.address, c.customer_type, c.status, c.created_at,
            COALESCE(b.outstanding_balance, 0) AS outstanding_balance,
            pl.plan_name AS active_plan_name,
            sub.subscription_id AS active_subscription_id
     FROM customers c
     LEFT JOIN (
       SELECT customer_id, ROUND(SUM(total_amount - paid_amount), 2) AS outstanding_balance
       FROM bills
       GROUP BY customer_id
     ) b ON b.customer_id = c.customer_id
     LEFT JOIN subscriptions sub ON sub.customer_id = c.customer_id AND sub.status = 'ACTIVE'
     LEFT JOIN plans pl ON pl.plan_id = sub.plan_id
     ${whereSql}
     ORDER BY ${params.sortBy} ${params.sortDir}
     LIMIT ? OFFSET ?`,
    [...args, params.limit, params.offset],
  );

  return buildPaginated(rows, total, params.page, params.limit);
}

export async function createCustomer(input: {
  full_name: string;
  phone: string;
  address: string;
  customer_type: 'MONTHLY' | 'REGULAR';
  status?: 'ACTIVE' | 'SUSPENDED' | 'CLOSED';
}) {
  const [res] = await pool.execute<DbResult>(
    `INSERT INTO customers (full_name, phone, address, customer_type, status)
     VALUES (?, ?, ?, ?, ?)`,
    [
      input.full_name.trim(),
      input.phone.trim(),
      input.address.trim(),
      input.customer_type,
      input.status ?? 'ACTIVE',
    ],
  );
  const [rows] = await pool.query<DbRow[]>('SELECT * FROM customers WHERE customer_id = ?', [
    res.insertId,
  ]);
  return rows[0];
}

export async function updateCustomer(
  customerId: number,
  input: {
    full_name?: string;
    phone?: string;
    address?: string;
    customer_type?: 'MONTHLY' | 'REGULAR';
    status?: 'ACTIVE' | 'SUSPENDED' | 'CLOSED';
  },
) {
  const [existing] = await pool.query<DbRow[]>('SELECT * FROM customers WHERE customer_id = ?', [
    customerId,
  ]);
  if (!existing[0]) throw Errors.notFound('Customer not found');

  const updates: string[] = [];
  const args: Array<string | number | boolean | null> = [];

  if (input.full_name !== undefined) {
    updates.push('full_name = ?');
    args.push(input.full_name.trim());
  }
  if (input.phone !== undefined) {
    updates.push('phone = ?');
    args.push(input.phone.trim());
  }
  if (input.address !== undefined) {
    updates.push('address = ?');
    args.push(input.address.trim());
  }
  if (input.customer_type !== undefined) {
    updates.push('customer_type = ?');
    args.push(input.customer_type);
  }
  if (input.status !== undefined) {
    updates.push('status = ?');
    args.push(input.status);
  }

  if (updates.length > 0) {
    await pool.execute(`UPDATE customers SET ${updates.join(', ')} WHERE customer_id = ?`, [
      ...args,
      customerId,
    ]);
  }
  const [rows] = await pool.query<DbRow[]>('SELECT * FROM customers WHERE customer_id = ?', [
    customerId,
  ]);
  return rows[0];
}

/**
 * Customer 360 summary: profile, active subscription, last 10 deliveries,
 * bills, payments, additional purchases, and exact outstanding balance.
 */
export async function getCustomerSummary(customerId: number) {
  const [custRows] = await pool.query<DbRow[]>(
    'SELECT * FROM customers WHERE customer_id = ?',
    [customerId],
  );
  if (!custRows[0]) throw Errors.notFound('Customer not found');

  const [subRows] = await pool.query<DbRow[]>(
    `SELECT s.*, p.plan_name, p.delivery_charge
     FROM subscriptions s
     JOIN plans p ON p.plan_id = s.plan_id
     WHERE s.customer_id = ?
     ORDER BY (s.status = 'ACTIVE') DESC, s.start_date DESC
     LIMIT 1`,
    [customerId],
  );

  let activeSubscription = subRows[0] ?? null;
  if (activeSubscription) {
    const [items] = await pool.query<DbRow[]>(
      `SELECT pi.plan_item_id, pi.product_id, pr.product_name, pr.unit, pr.selling_price, pi.daily_qty
       FROM plan_items pi
       JOIN products pr ON pr.product_id = pi.product_id
       WHERE pi.plan_id = ?`,
      [activeSubscription.plan_id],
    );
    activeSubscription = { ...activeSubscription, items };
  }

  const [deliveries] = await pool.query<DbRow[]>(
    `SELECT d.delivery_id, d.delivery_date, d.status, d.actual_time, d.remarks,
            u.full_name AS rider_name,
            COALESCE(di_sum.amount, 0) AS delivery_total
     FROM deliveries d
     JOIN subscriptions s ON s.subscription_id = d.subscription_id
     LEFT JOIN users u ON u.user_id = d.delivery_user_id
     LEFT JOIN (
       SELECT delivery_id, ROUND(SUM(quantity * unit_price), 2) AS amount
       FROM delivery_items
       GROUP BY delivery_id
     ) di_sum ON di_sum.delivery_id = d.delivery_id
     WHERE s.customer_id = ?
     ORDER BY d.delivery_date DESC
     LIMIT 10`,
    [customerId],
  );

  const [bills] = await pool.query<DbRow[]>(
    `SELECT bill_id, bill_month, delivery_charge, total_amount, paid_amount,
            ROUND(total_amount - paid_amount, 2) AS balance, status, created_at
     FROM bills
     WHERE customer_id = ?
     ORDER BY bill_month DESC`,
    [customerId],
  );

  const [payments] = await pool.query<DbRow[]>(
    `SELECT py.payment_id, py.bill_id, b.bill_month, py.payment_date, py.amount, py.method,
            u.full_name AS recorded_by_name
     FROM payments py
     JOIN bills b ON b.bill_id = py.bill_id
     LEFT JOIN users u ON u.user_id = py.recorded_by
     WHERE b.customer_id = ?
     ORDER BY py.payment_date DESC, py.payment_id DESC
     LIMIT 20`,
    [customerId],
  );

  const [additionalSales] = await pool.query<DbRow[]>(
    `SELECT sa.sale_id, sa.sale_date, sa.discount,
            COALESCE(SUM(si.quantity * si.unit_price), 0) AS subtotal,
            ROUND(COALESCE(SUM(si.quantity * si.unit_price), 0) - sa.discount, 2) AS net_total
     FROM sales sa
     LEFT JOIN sale_items si ON si.sale_id = sa.sale_id
     WHERE sa.sale_type = 'ADDITIONAL' AND sa.customer_id = ?
     GROUP BY sa.sale_id, sa.sale_date, sa.discount
     ORDER BY sa.sale_date DESC, sa.sale_id DESC
     LIMIT 15`,
    [customerId],
  );

  const outstandingBalance = round2(
    bills.reduce((acc, b) => acc + Number(b.total_amount) - Number(b.paid_amount), 0),
  );

  return {
    customer: custRows[0],
    activeSubscription,
    lastDeliveries: deliveries,
    bills,
    payments,
    additionalSales,
    outstandingBalance,
  };
}
