import { pool, withTransaction, DbRow, DbResult } from '../config/db';
import { Errors } from '../utils/errors';
import { round3, toDateStr } from '../utils/dates';
import { logInventoryMovement } from '../utils/audit';

/**
 * Generate daily deliveries for a specific date.
 * Business Rules:
 * - Only ACTIVE subscriptions inside their [start_date, end_date] range.
 * - One delivery per subscription per day (duplicates skipped idempotently).
 * - Delivery items snapshot the current selling_price at generation time.
 * - Stock is NOT deducted here; stock decreases ONLY when status becomes DELIVERED.
 * - Distributes newly generated deliveries across active riders (round-robin) if any exist.
 */
export async function generateDeliveriesForDate(dateStr: string) {
  return withTransaction(async (conn) => {
    const [riders] = await conn.query<DbRow[]>(
      `SELECT user_id FROM users WHERE role = 'DELIVERY' AND is_active = TRUE ORDER BY user_id ASC`,
    );
    const riderIds = riders.map((r) => Number(r.user_id));

    const [activeSubs] = await conn.query<DbRow[]>(
      `SELECT s.subscription_id, s.plan_id, s.customer_id
       FROM subscriptions s
       JOIN customers c ON c.customer_id = s.customer_id
       WHERE s.status = 'ACTIVE'
         AND c.status = 'ACTIVE'
         AND s.start_date <= ?
         AND (s.end_date IS NULL OR s.end_date >= ?)
       ORDER BY s.subscription_id ASC`,
      [dateStr, dateStr],
    );

    let created = 0;
    let skipped = 0;

    for (let i = 0; i < activeSubs.length; i++) {
      const sub = activeSubs[i];
      const [existing] = await conn.query<DbRow[]>(
        `SELECT delivery_id FROM deliveries WHERE subscription_id = ? AND delivery_date = ?`,
        [sub.subscription_id, dateStr],
      );
      if (existing[0]) {
        skipped++;
        continue;
      }

      const [planItems] = await conn.query<DbRow[]>(
        `SELECT pi.product_id, pi.daily_qty, p.selling_price
         FROM plan_items pi
         JOIN products p ON p.product_id = pi.product_id
         WHERE pi.plan_id = ?`,
        [sub.plan_id],
      );
      if (planItems.length === 0) {
        skipped++;
        continue;
      }

      const riderId = riderIds.length > 0 ? riderIds[i % riderIds.length] : null;
      const [dRes] = await conn.execute<DbResult>(
        `INSERT INTO deliveries (subscription_id, delivery_date, status, delivery_user_id)
         VALUES (?, ?, 'PENDING', ?)`,
        [sub.subscription_id, dateStr, riderId],
      );

      for (const item of planItems) {
        await conn.execute(
          `INSERT INTO delivery_items (delivery_id, product_id, quantity, unit_price)
           VALUES (?, ?, ?, ?)`,
          [dRes.insertId, item.product_id, item.daily_qty, item.selling_price],
        );
      }
      created++;
    }

    return { date: dateStr, created, skipped, total_active_subscriptions: activeSubs.length };
  });
}

export async function listDeliveries(filters: {
  date?: string;
  from?: string;
  to?: string;
  status?: string;
  riderId?: number;
  search?: string;
}) {
  const where: string[] = [];
  const args: unknown[] = [];

  if (filters.date) {
    where.push('d.delivery_date = ?');
    args.push(filters.date);
  } else {
    if (filters.from) {
      where.push('d.delivery_date >= ?');
      args.push(filters.from);
    }
    if (filters.to) {
      where.push('d.delivery_date <= ?');
      args.push(filters.to);
    }
  }
  if (filters.status) {
    where.push('d.status = ?');
    args.push(filters.status);
  }
  if (filters.riderId) {
    where.push('d.delivery_user_id = ?');
    args.push(filters.riderId);
  }
  if (filters.search) {
    where.push('(c.full_name LIKE ? OR c.address LIKE ? OR c.phone LIKE ?)');
    args.push(`%${filters.search}%`, `%${filters.search}%`, `%${filters.search}%`);
  }
  const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

  const [rows] = await pool.query<DbRow[]>(
    `SELECT d.delivery_id, d.subscription_id, d.delivery_date, d.status,
            d.delivery_user_id, u.full_name AS rider_name,
            d.actual_time, d.remarks,
            c.customer_id, c.full_name AS customer_name, c.phone AS customer_phone, c.address AS customer_address,
            pl.plan_name
     FROM deliveries d
     JOIN subscriptions s ON s.subscription_id = d.subscription_id
     JOIN customers c ON c.customer_id = s.customer_id
     JOIN plans pl ON pl.plan_id = s.plan_id
     LEFT JOIN users u ON u.user_id = d.delivery_user_id
     ${whereSql}
     ORDER BY d.delivery_date DESC, c.full_name ASC
     LIMIT 300`,
    args,
  );

  if (rows.length === 0) return [];

  const ids = rows.map((r) => Number(r.delivery_id));
  const placeholders = ids.map(() => '?').join(',');
  const [itemRows] = await pool.query<DbRow[]>(
    `SELECT di.item_id, di.delivery_id, di.product_id, p.product_name, p.unit,
            di.quantity, di.unit_price, ROUND(di.quantity * di.unit_price, 2) AS line_total
     FROM delivery_items di
     JOIN products p ON p.product_id = di.product_id
     WHERE di.delivery_id IN (${placeholders})
     ORDER BY di.item_id ASC`,
    ids,
  );

  const itemsByDelivery = new Map<number, DbRow[]>();
  for (const item of itemRows) {
    const did = Number(item.delivery_id);
    if (!itemsByDelivery.has(did)) itemsByDelivery.set(did, []);
    itemsByDelivery.get(did)!.push(item);
  }

  return rows.map((r) => {
    const items = itemsByDelivery.get(Number(r.delivery_id)) ?? [];
    const total = items.reduce((sum, i) => sum + Number(i.line_total), 0);
    return {
      ...r,
      items,
      total_amount: Math.round(total * 100) / 100,
    };
  });
}

export async function getMyDeliveries(riderUserId: number, dateStr?: string) {
  return listDeliveries({
    date: dateStr ?? toDateStr(new Date()),
    riderId: riderUserId,
  });
}

/**
 * Update a delivery (mark DELIVERED / MISSED, or reassign rider while PENDING).
 * Business Rules:
 * - Completed deliveries (DELIVERED or MISSED) cannot be changed.
 * - A DELIVERY rider can only update their own assigned deliveries.
 * - Marking DELIVERED deducts stock for each delivery_item inside the same DB transaction
 *   (and rejects if any product has insufficient stock).
 */
export async function updateDelivery(
  deliveryId: number,
  input: {
    status?: 'DELIVERED' | 'MISSED';
    remarks?: string | null;
    delivery_user_id?: number | null;
  },
  actor: { user_id: number; role: string },
) {
  return withTransaction(async (conn) => {
    const [rows] = await conn.query<DbRow[]>(
      'SELECT * FROM deliveries WHERE delivery_id = ? FOR UPDATE',
      [deliveryId],
    );
    const delivery = rows[0];
    if (!delivery) throw Errors.notFound('Delivery not found');

    if (actor.role === 'DELIVERY' && Number(delivery.delivery_user_id) !== actor.user_id) {
      throw Errors.forbidden('You can only update deliveries assigned to you');
    }

    // Reassigning rider (only managers/admins, and only before completion)
    if (input.delivery_user_id !== undefined && !input.status) {
      if (actor.role === 'DELIVERY') {
        throw Errors.forbidden('Riders cannot reassign deliveries');
      }
      if (delivery.status !== 'PENDING') {
        throw Errors.badRequest('Cannot reassign a completed delivery');
      }
      await conn.execute(
        'UPDATE deliveries SET delivery_user_id = ? WHERE delivery_id = ?',
        [input.delivery_user_id, deliveryId],
      );
      const [updated] = await conn.query<DbRow[]>(
        'SELECT * FROM deliveries WHERE delivery_id = ?',
        [deliveryId],
      );
      return updated[0];
    }

    if (delivery.status !== 'PENDING') {
      throw Errors.badRequest(
        `This delivery is already marked as ${delivery.status} and cannot be changed.`,
      );
    }

    if (!input.status) {
      throw Errors.badRequest('Status (DELIVERED or MISSED) is required');
    }

    if (input.status === 'DELIVERED') {
      const [items] = await conn.query<DbRow[]>(
        `SELECT di.product_id, di.quantity, p.product_name, p.stock_qty
         FROM delivery_items di
         JOIN products p ON p.product_id = di.product_id
         WHERE di.delivery_id = ?
         FOR UPDATE`,
        [deliveryId],
      );

      for (const item of items) {
        const available = round3(Number(item.stock_qty));
        const requested = round3(Number(item.quantity));
        if (available < requested) {
          throw Errors.insufficientStock(String(item.product_name), available, requested);
        }
        const after = round3(available - requested);
        await conn.execute('UPDATE products SET stock_qty = ? WHERE product_id = ?', [
          after,
          item.product_id,
        ]);
        await logInventoryMovement(conn, {
          productId: Number(item.product_id),
          movementType: 'DELIVERY',
          qtyChange: -requested,
          stockBefore: available,
          stockAfter: after,
          refType: 'DELIVERY',
          refId: deliveryId,
          reason: `Delivery #${deliveryId} delivered`,
          createdBy: actor.user_id,
        });
      }
    }

    await conn.execute(
      `UPDATE deliveries
       SET status = ?, actual_time = NOW(), remarks = ?
       WHERE delivery_id = ?`,
      [input.status, input.remarks?.trim() || null, deliveryId],
    );

    const [updated] = await conn.query<DbRow[]>(
      `SELECT d.*, u.full_name AS rider_name
       FROM deliveries d
       LEFT JOIN users u ON u.user_id = d.delivery_user_id
       WHERE d.delivery_id = ?`,
      [deliveryId],
    );
    return updated[0];
  });
}

export async function getDeliveryPerformance(month?: string) {
  const where = month ? `WHERE DATE_FORMAT(d.delivery_date, '%Y-%m') = ?` : '';
  const args = month ? [month.slice(0, 7)] : [];

  const [byRider] = await pool.query<DbRow[]>(
    `SELECT COALESCE(u.user_id, 0) AS rider_id,
            COALESCE(u.full_name, 'Unassigned') AS rider_name,
            COUNT(*) AS total_deliveries,
            SUM(CASE WHEN d.status = 'DELIVERED' THEN 1 ELSE 0 END) AS delivered_count,
            SUM(CASE WHEN d.status = 'MISSED' THEN 1 ELSE 0 END) AS missed_count,
            SUM(CASE WHEN d.status = 'PENDING' THEN 1 ELSE 0 END) AS pending_count,
            ROUND(100 * SUM(CASE WHEN d.status = 'DELIVERED' THEN 1 ELSE 0 END) /
              NULLIF(SUM(CASE WHEN d.status IN ('DELIVERED','MISSED') THEN 1 ELSE 0 END), 0), 1) AS completion_rate
     FROM deliveries d
     LEFT JOIN users u ON u.user_id = d.delivery_user_id
     ${where}
     GROUP BY u.user_id, u.full_name
     ORDER BY delivered_count DESC`,
    args,
  );

  const [monthlyTrend] = await pool.query<DbRow[]>(
    `SELECT DATE_FORMAT(d.delivery_date, '%Y-%m') AS month,
            SUM(CASE WHEN d.status = 'DELIVERED' THEN 1 ELSE 0 END) AS delivered,
            SUM(CASE WHEN d.status = 'MISSED' THEN 1 ELSE 0 END) AS missed,
            SUM(CASE WHEN d.status = 'PENDING' THEN 1 ELSE 0 END) AS pending
     FROM deliveries d
     WHERE d.delivery_date >= DATE_SUB(CURDATE(), INTERVAL 6 MONTH)
     GROUP BY DATE_FORMAT(d.delivery_date, '%Y-%m')
     ORDER BY month ASC`,
  );

  return { byRider, monthlyTrend };
}
