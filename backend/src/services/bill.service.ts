import { pool, withTransaction, DbRow, DbResult } from '../config/db';
import { Errors } from '../utils/errors';
import { buildPaginated, PaginationParams } from '../utils/pagination';
import { round2, toMonthEnd, toMonthStart } from '../utils/dates';
import { logAudit } from '../utils/audit';

/**
 * Generate monthly bills for all customers who have non-zero charges in the given month.
 * Formula:
 *   bill_total = delivered subscription items
 *              + additional purchases (minus their discounts)
 *              + plan delivery charge (if the customer had at least one delivered subscription day that month)
 *
 * Business Rules:
 * - One bill per customer per month (idempotent; existing bills are skipped without duplicates).
 * - Customers with zero total amount are skipped.
 * - All created bills are logged to audit_logs inside the transaction.
 */
export async function generateMonthlyBills(monthInput: string, actorId: number) {
  let monthStart: string;
  try {
    monthStart = toMonthStart(monthInput);
  } catch (err) {
    throw Errors.badRequest((err as Error).message);
  }
  const monthEnd = toMonthEnd(monthStart);

  return withTransaction(async (conn) => {
    const [customers] = await conn.query<DbRow[]>(
      `SELECT customer_id, full_name FROM customers ORDER BY customer_id ASC`,
    );

    let created = 0;
    let skippedExisting = 0;
    let skippedZero = 0;
    const createdBillIds: number[] = [];

    for (const c of customers) {
      const customerId = Number(c.customer_id);

      // Skip if bill already exists for this customer + month
      const [existing] = await conn.query<DbRow[]>(
        `SELECT bill_id FROM bills WHERE customer_id = ? AND bill_month = ?`,
        [customerId, monthStart],
      );
      if (existing[0]) {
        skippedExisting++;
        continue;
      }

      // 1. Delivered subscription lines (uses snapshotted unit_price on delivery_items)
      const [delivRows] = await conn.query<DbRow[]>(
        `SELECT COALESCE(SUM(di.quantity * di.unit_price), 0) AS total
         FROM deliveries d
         JOIN subscriptions s ON s.subscription_id = d.subscription_id
         JOIN delivery_items di ON di.delivery_id = d.delivery_id
         WHERE s.customer_id = ?
           AND d.status = 'DELIVERED'
           AND d.delivery_date BETWEEN ? AND ?`,
        [customerId, monthStart, monthEnd],
      );
      const deliveryItemsTotal = round2(Number(delivRows[0].total ?? 0));

      // 2. Additional purchases minus discounts (uses snapshotted unit_price on sale_items)
      const [addRows] = await conn.query<DbRow[]>(
        `SELECT
           COALESCE(SUM(item_sum), 0) AS gross,
           COALESCE(SUM(discount), 0) AS disc
         FROM (
           SELECT sa.sale_id, sa.discount, COALESCE(SUM(si.quantity * si.unit_price), 0) AS item_sum
           FROM sales sa
           LEFT JOIN sale_items si ON si.sale_id = sa.sale_id
           WHERE sa.sale_type = 'ADDITIONAL'
             AND sa.customer_id = ?
             AND sa.sale_date BETWEEN ? AND ?
           GROUP BY sa.sale_id, sa.discount
         ) t`,
        [customerId, monthStart, monthEnd],
      );
      const additionalTotal = round2(
        Number(addRows[0].gross ?? 0) - Number(addRows[0].disc ?? 0),
      );

      // 3. Plan delivery charge (charged once per month if customer received any delivered order)
      const [chargeRows] = await conn.query<DbRow[]>(
        `SELECT COALESCE(MAX(pl.delivery_charge), 0) AS charge
         FROM subscriptions s
         JOIN plans pl ON pl.plan_id = s.plan_id
         WHERE s.customer_id = ?
           AND EXISTS (
             SELECT 1 FROM deliveries d
             WHERE d.subscription_id = s.subscription_id
               AND d.status = 'DELIVERED'
               AND d.delivery_date BETWEEN ? AND ?
           )`,
        [customerId, monthStart, monthEnd],
      );
      const deliveryCharge = round2(Number(chargeRows[0].charge ?? 0));

      const billTotal = round2(deliveryItemsTotal + additionalTotal + deliveryCharge);
      if (billTotal <= 0) {
        skippedZero++;
        continue;
      }

      const [res] = await conn.execute<DbResult>(
        `INSERT INTO bills (customer_id, bill_month, delivery_charge, total_amount, paid_amount, status)
         VALUES (?, ?, ?, ?, 0, 'UNPAID')`,
        [customerId, monthStart, deliveryCharge, billTotal],
      );
      createdBillIds.push(res.insertId);
      created++;

      await logAudit(conn, {
        userId: actorId,
        action: 'BILL_CREATED',
        entityType: 'BILL',
        entityId: res.insertId,
        details: {
          customer_id: customerId,
          bill_month: monthStart,
          delivery_items_total: deliveryItemsTotal,
          additional_total: additionalTotal,
          delivery_charge: deliveryCharge,
          total_amount: billTotal,
        },
      });
    }

    return {
      bill_month: monthStart,
      created,
      skipped_existing: skippedExisting,
      skipped_zero: skippedZero,
      created_bill_ids: createdBillIds,
    };
  });
}

export async function listBills(
  params: PaginationParams,
  filters: { status?: string; month?: string; customerId?: number },
) {
  const where: string[] = [];
  const args: unknown[] = [];

  if (params.search) {
    where.push('(c.full_name LIKE ? OR c.phone LIKE ?)');
    args.push(`%${params.search}%`, `%${params.search}%`);
  }
  if (filters.status) {
    where.push('b.status = ?');
    args.push(filters.status);
  }
  if (filters.month) {
    const mStart = toMonthStart(filters.month);
    where.push('b.bill_month = ?');
    args.push(mStart);
  }
  if (filters.customerId) {
    where.push('b.customer_id = ?');
    args.push(filters.customerId);
  }
  const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

  const [countRows] = await pool.query<DbRow[]>(
    `SELECT COUNT(*) AS total
     FROM bills b
     JOIN customers c ON c.customer_id = b.customer_id
     ${whereSql}`,
    args,
  );
  const total = Number(countRows[0].total);

  const [rows] = await pool.query<DbRow[]>(
    `SELECT b.bill_id, b.customer_id, c.full_name AS customer_name, c.phone AS customer_phone,
            b.bill_month, b.delivery_charge, b.total_amount, b.paid_amount,
            ROUND(b.total_amount - b.paid_amount, 2) AS balance,
            b.status, b.created_at
     FROM bills b
     JOIN customers c ON c.customer_id = b.customer_id
     ${whereSql}
     ORDER BY ${params.sortBy} ${params.sortDir}
     LIMIT ? OFFSET ?`,
    [...args, params.limit, params.offset],
  );

  return buildPaginated(rows, total, params.page, params.limit);
}

export async function getBillById(billId: number) {
  const [billRows] = await pool.query<DbRow[]>(
    `SELECT b.*, c.full_name AS customer_name, c.phone AS customer_phone, c.address AS customer_address,
            ROUND(b.total_amount - b.paid_amount, 2) AS balance
     FROM bills b
     JOIN customers c ON c.customer_id = b.customer_id
     WHERE b.bill_id = ?`,
    [billId],
  );
  const bill = billRows[0];
  if (!bill) throw Errors.notFound('Bill not found');

  const monthStart = String(bill.bill_month).slice(0, 10);
  const monthEnd = toMonthEnd(monthStart);

  // Delivered subscription lines grouped by product & snapshotted unit_price
  const [deliveryLines] = await pool.query<DbRow[]>(
    `SELECT p.product_id, p.product_name, p.unit, di.unit_price,
            COUNT(DISTINCT d.delivery_id) AS days_count,
            SUM(di.quantity) AS total_qty,
            ROUND(SUM(di.quantity * di.unit_price), 2) AS line_total
     FROM deliveries d
     JOIN subscriptions s ON s.subscription_id = d.subscription_id
     JOIN delivery_items di ON di.delivery_id = d.delivery_id
     JOIN products p ON p.product_id = di.product_id
     WHERE s.customer_id = ?
       AND d.status = 'DELIVERED'
       AND d.delivery_date BETWEEN ? AND ?
     GROUP BY p.product_id, p.product_name, p.unit, di.unit_price
     ORDER BY p.product_name ASC`,
    [bill.customer_id, monthStart, monthEnd],
  );

  // Additional purchases inside the bill month
  const [additionalSales] = await pool.query<DbRow[]>(
    `SELECT sa.sale_id, sa.sale_date, sa.discount,
            p.product_name, p.unit, si.quantity, si.unit_price,
            ROUND(si.quantity * si.unit_price, 2) AS line_total
     FROM sales sa
     JOIN sale_items si ON si.sale_id = sa.sale_id
     JOIN products p ON p.product_id = si.product_id
     WHERE sa.sale_type = 'ADDITIONAL'
       AND sa.customer_id = ?
       AND sa.sale_date BETWEEN ? AND ?
     ORDER BY sa.sale_date ASC, sa.sale_id ASC`,
    [bill.customer_id, monthStart, monthEnd],
  );

  // Payments made against this bill
  const [payments] = await pool.query<DbRow[]>(
    `SELECT py.payment_id, py.payment_date, py.amount, py.method, py.created_at,
            u.full_name AS recorded_by_name
     FROM payments py
     LEFT JOIN users u ON u.user_id = py.recorded_by
     WHERE py.bill_id = ?
     ORDER BY py.payment_date ASC, py.payment_id ASC`,
    [billId],
  );

  const deliverySubtotal = round2(
    deliveryLines.reduce((sum, l) => sum + Number(l.line_total), 0),
  );
  const seenSales = new Set<number>();
  let additionalGross = 0;
  let additionalDiscount = 0;
  for (const row of additionalSales) {
    additionalGross += Number(row.line_total);
    const sid = Number(row.sale_id);
    if (!seenSales.has(sid)) {
      seenSales.add(sid);
      additionalDiscount += Number(row.discount);
    }
  }

  return {
    bill,
    deliveryLines,
    additionalLines: additionalSales,
    payments,
    breakdown: {
      delivery_subtotal: deliverySubtotal,
      additional_gross: round2(additionalGross),
      additional_discount: round2(additionalDiscount),
      additional_net: round2(additionalGross - additionalDiscount),
      delivery_charge: round2(Number(bill.delivery_charge)),
      total_amount: round2(Number(bill.total_amount)),
      paid_amount: round2(Number(bill.paid_amount)),
      balance: round2(Number(bill.total_amount) - Number(bill.paid_amount)),
    },
  };
}

/**
 * Business Rule: A bill with any payments cannot be deleted.
 */
export async function deleteBill(billId: number, actorId: number) {
  return withTransaction(async (conn) => {
    const [billRows] = await conn.query<DbRow[]>(
      'SELECT * FROM bills WHERE bill_id = ? FOR UPDATE',
      [billId],
    );
    if (!billRows[0]) throw Errors.notFound('Bill not found');

    const [payRows] = await conn.query<DbRow[]>(
      'SELECT COUNT(*) AS cnt FROM payments WHERE bill_id = ?',
      [billId],
    );
    if (Number(payRows[0].cnt) > 0 || Number(billRows[0].paid_amount) > 0) {
      throw Errors.conflict('Cannot delete a bill that already has payments recorded.');
    }

    await conn.execute('DELETE FROM bills WHERE bill_id = ?', [billId]);
    await logAudit(conn, {
      userId: actorId,
      action: 'BILL_DELETED',
      entityType: 'BILL',
      entityId: billId,
      details: {
        customer_id: billRows[0].customer_id,
        bill_month: billRows[0].bill_month,
        total_amount: billRows[0].total_amount,
      },
    });
  });
}

/**
 * Outstanding balances with aging buckets:
 * current (0 days overdue since month end), 1-15, 16-30, over 30 days.
 */
export async function getOutstandingBalances() {
  const [rows] = await pool.query<DbRow[]>(
    `SELECT b.bill_id, b.customer_id, c.full_name AS customer_name, c.phone AS customer_phone,
            b.bill_month, b.total_amount, b.paid_amount,
            ROUND(b.total_amount - b.paid_amount, 2) AS balance,
            b.status,
            GREATEST(0, DATEDIFF(CURDATE(), LAST_DAY(b.bill_month))) AS days_overdue
     FROM bills b
     JOIN customers c ON c.customer_id = b.customer_id
     WHERE b.status IN ('UNPAID', 'PARTIAL')
     ORDER BY days_overdue DESC, balance DESC`,
  );

  const buckets = {
    current: 0,
    days_1_15: 0,
    days_16_30: 0,
    over_30: 0,
    total_outstanding: 0,
  };

  const enriched = rows.map((r) => {
    const balance = Number(r.balance);
    const days = Number(r.days_overdue);
    let bucket: 'CURRENT' | '1-15' | '16-30' | '30+' = 'CURRENT';
    if (days > 30) {
      bucket = '30+';
      buckets.over_30 = round2(buckets.over_30 + balance);
    } else if (days >= 16) {
      bucket = '16-30';
      buckets.days_16_30 = round2(buckets.days_16_30 + balance);
    } else if (days >= 1) {
      bucket = '1-15';
      buckets.days_1_15 = round2(buckets.days_1_15 + balance);
    } else {
      buckets.current = round2(buckets.current + balance);
    }
    buckets.total_outstanding = round2(buckets.total_outstanding + balance);
    return { ...r, aging_bucket: bucket };
  });

  return { buckets, bills: enriched };
}
