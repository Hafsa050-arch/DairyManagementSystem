import { pool, withTransaction, DbRow, DbResult } from '../config/db';
import { Errors } from '../utils/errors';

export async function listPlans() {
  const [plans] = await pool.query<DbRow[]>(
    `SELECT p.plan_id, p.plan_name, p.delivery_charge,
            (SELECT COUNT(*) FROM subscriptions s WHERE s.plan_id = p.plan_id AND s.status = 'ACTIVE') AS active_subscribers
     FROM plans p
     ORDER BY p.plan_name ASC`,
  );

  const [allItems] = await pool.query<DbRow[]>(
    `SELECT pi.plan_item_id, pi.plan_id, pi.product_id, pr.product_name, pr.unit, pr.selling_price, pi.daily_qty
     FROM plan_items pi
     JOIN products pr ON pr.product_id = pi.product_id
     ORDER BY pi.plan_item_id ASC`,
  );

  const itemsByPlan = new Map<number, DbRow[]>();
  for (const item of allItems) {
    const pid = Number(item.plan_id);
    if (!itemsByPlan.has(pid)) itemsByPlan.set(pid, []);
    itemsByPlan.get(pid)!.push(item);
  }

  return plans.map((pl) => {
    const items = itemsByPlan.get(Number(pl.plan_id)) ?? [];
    const estimatedDailyValue = items.reduce(
      (sum, i) => sum + Number(i.daily_qty) * Number(i.selling_price),
      0,
    );
    return {
      ...pl,
      items,
      estimated_daily_value: Math.round(estimatedDailyValue * 100) / 100,
    };
  });
}

export async function getPlanById(planId: number) {
  const [plans] = await pool.query<DbRow[]>('SELECT * FROM plans WHERE plan_id = ?', [planId]);
  if (!plans[0]) throw Errors.notFound('Plan not found');

  const [items] = await pool.query<DbRow[]>(
    `SELECT pi.plan_item_id, pi.plan_id, pi.product_id, pr.product_name, pr.unit, pr.selling_price, pi.daily_qty
     FROM plan_items pi
     JOIN products pr ON pr.product_id = pi.product_id
     WHERE pi.plan_id = ?`,
    [planId],
  );
  return { ...plans[0], items };
}

export async function createPlan(input: {
  plan_name: string;
  delivery_charge: number;
  items: { product_id: number; daily_qty: number }[];
}) {
  const planId = await withTransaction(async (conn) => {
    const [res] = await conn.execute<DbResult>(
      'INSERT INTO plans (plan_name, delivery_charge) VALUES (?, ?)',
      [input.plan_name.trim(), input.delivery_charge],
    );
    const id = res.insertId;
    const seen = new Set<number>();
    for (const item of input.items) {
      if (seen.has(item.product_id)) {
        throw Errors.badRequest('Duplicate product in plan items');
      }
      seen.add(item.product_id);
      await conn.execute(
        'INSERT INTO plan_items (plan_id, product_id, daily_qty) VALUES (?, ?, ?)',
        [id, item.product_id, item.daily_qty],
      );
    }
    return id;
  });

  return getPlanById(planId);
}

export async function updatePlan(
  planId: number,
  input: {
    plan_name?: string;
    delivery_charge?: number;
    items?: { product_id: number; daily_qty: number }[];
  },
) {
  await withTransaction(async (conn) => {
    const [existing] = await conn.query<DbRow[]>('SELECT * FROM plans WHERE plan_id = ?', [planId]);
    if (!existing[0]) throw Errors.notFound('Plan not found');

    if (input.plan_name !== undefined || input.delivery_charge !== undefined) {
      await conn.execute(
        'UPDATE plans SET plan_name = ?, delivery_charge = ? WHERE plan_id = ?',
        [
          input.plan_name?.trim() ?? existing[0].plan_name,
          input.delivery_charge ?? existing[0].delivery_charge,
          planId,
        ],
      );
    }

    if (input.items !== undefined) {
      const seen = new Set<number>();
      for (const item of input.items) {
        if (seen.has(item.product_id)) {
          throw Errors.badRequest('Duplicate product in plan items');
        }
        seen.add(item.product_id);
      }
      await conn.execute('DELETE FROM plan_items WHERE plan_id = ?', [planId]);
      for (const item of input.items) {
        await conn.execute(
          'INSERT INTO plan_items (plan_id, product_id, daily_qty) VALUES (?, ?, ?)',
          [planId, item.product_id, item.daily_qty],
        );
      }
    }
  });

  return getPlanById(planId);
}
