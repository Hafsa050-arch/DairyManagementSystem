import { pool, withTransaction, DbRow } from '../config/db';
import { Errors } from '../utils/errors';
import { buildPaginated, PaginationParams } from '../utils/pagination';
import { round3 } from '../utils/dates';
import { logAudit, logInventoryMovement } from '../utils/audit';

export async function listInventory(
  params: PaginationParams,
  filters: { status?: 'OK' | 'LOW' | 'OUT'; categoryId?: number },
) {
  const where: string[] = [];
  const args: unknown[] = [];

  if (params.search) {
    where.push('(p.product_name LIKE ? OR c.category_name LIKE ?)');
    args.push(`%${params.search}%`, `%${params.search}%`);
  }
  if (filters.categoryId) {
    where.push('p.category_id = ?');
    args.push(filters.categoryId);
  }
  if (filters.status === 'OUT') {
    where.push('p.stock_qty <= 0');
  } else if (filters.status === 'LOW') {
    where.push('p.stock_qty > 0 AND p.stock_qty <= p.reorder_level');
  } else if (filters.status === 'OK') {
    where.push('p.stock_qty > p.reorder_level');
  }

  const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

  const [countRows] = await pool.query<DbRow[]>(
    `SELECT COUNT(*) AS total
     FROM products p
     JOIN categories c ON c.category_id = p.category_id
     ${whereSql}`,
    args,
  );
  const total = Number(countRows[0].total);

  const [rows] = await pool.query<DbRow[]>(
    `SELECT p.product_id, p.product_name, p.category_id, c.category_name, p.unit,
            p.cost_price, p.selling_price, p.reorder_level, p.stock_qty, p.is_active,
            ROUND(p.stock_qty * p.cost_price, 2) AS stock_value,
            CASE
              WHEN p.stock_qty <= 0 THEN 'OUT'
              WHEN p.stock_qty <= p.reorder_level THEN 'LOW'
              ELSE 'OK'
            END AS status
     FROM products p
     JOIN categories c ON c.category_id = p.category_id
     ${whereSql}
     ORDER BY ${params.sortBy} ${params.sortDir}
     LIMIT ? OFFSET ?`,
    [...args, params.limit, params.offset],
  );

  const [summaryRows] = await pool.query<DbRow[]>(
    `SELECT
       COUNT(*) AS total_products,
       SUM(CASE WHEN stock_qty <= 0 THEN 1 ELSE 0 END) AS out_count,
       SUM(CASE WHEN stock_qty > 0 AND stock_qty <= reorder_level THEN 1 ELSE 0 END) AS low_count,
       SUM(CASE WHEN stock_qty > reorder_level THEN 1 ELSE 0 END) AS ok_count,
       COALESCE(ROUND(SUM(stock_qty * cost_price), 2), 0) AS total_stock_value
     FROM products
     WHERE is_active = TRUE`,
  );

  return {
    ...buildPaginated(rows, total, params.page, params.limit),
    summary: summaryRows[0],
  };
}

export async function getLowStockAlerts() {
  const [rows] = await pool.query<DbRow[]>(
    `SELECT p.product_id, p.product_name, c.category_name, p.unit,
            p.stock_qty, p.reorder_level, p.cost_price, p.selling_price,
            ROUND(p.reorder_level - p.stock_qty, 3) AS deficit,
            CASE WHEN p.stock_qty <= 0 THEN 'OUT' ELSE 'LOW' END AS status
     FROM products p
     JOIN categories c ON c.category_id = p.category_id
     WHERE p.is_active = TRUE AND p.stock_qty <= p.reorder_level
     ORDER BY p.stock_qty ASC`,
  );
  return rows;
}

/**
 * Manual stock adjustment (positive or negative) with mandatory reason.
 * Rejects any adjustment that would make stock negative.
 */
export async function adjustStock(
  input: { product_id: number; qty_change: number; reason: string },
  actorId: number,
) {
  if (input.qty_change === 0) {
    throw Errors.badRequest('Quantity change cannot be zero');
  }

  return withTransaction(async (conn) => {
    const [rows] = await conn.query<DbRow[]>(
      'SELECT product_id, product_name, stock_qty FROM products WHERE product_id = ? FOR UPDATE',
      [input.product_id],
    );
    const prod = rows[0];
    if (!prod) throw Errors.notFound('Product not found');

    const stockBefore = round3(Number(prod.stock_qty));
    const stockAfter = round3(stockBefore + input.qty_change);
    if (stockAfter < 0) {
      throw Errors.insufficientStock(
        String(prod.product_name),
        stockBefore,
        Math.abs(input.qty_change),
      );
    }

    await conn.execute('UPDATE products SET stock_qty = ? WHERE product_id = ?', [
      stockAfter,
      input.product_id,
    ]);

    await logInventoryMovement(conn, {
      productId: input.product_id,
      movementType: 'ADJUSTMENT',
      qtyChange: round3(input.qty_change),
      stockBefore,
      stockAfter,
      refType: 'MANUAL_ADJUSTMENT',
      refId: null,
      reason: input.reason.trim(),
      createdBy: actorId,
    });

    await logAudit(conn, {
      userId: actorId,
      action: 'STOCK_ADJUSTED',
      entityType: 'PRODUCT',
      entityId: input.product_id,
      details: {
        product_name: prod.product_name,
        qty_change: input.qty_change,
        stock_before: stockBefore,
        stock_after: stockAfter,
        reason: input.reason.trim(),
      },
    });

    return {
      product_id: input.product_id,
      product_name: String(prod.product_name),
      stock_before: stockBefore,
      stock_after: stockAfter,
      qty_change: round3(input.qty_change),
    };
  });
}

export async function listMovements(
  params: PaginationParams,
  filters: { productId?: number; movementType?: string },
) {
  const where: string[] = [];
  const args: unknown[] = [];

  if (params.search) {
    where.push('(p.product_name LIKE ? OR m.reason LIKE ?)');
    args.push(`%${params.search}%`, `%${params.search}%`);
  }
  if (filters.productId) {
    where.push('m.product_id = ?');
    args.push(filters.productId);
  }
  if (filters.movementType) {
    where.push('m.movement_type = ?');
    args.push(filters.movementType);
  }

  const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
  const [countRows] = await pool.query<DbRow[]>(
    `SELECT COUNT(*) AS total
     FROM inventory_movements m
     JOIN products p ON p.product_id = m.product_id
     ${whereSql}`,
    args,
  );
  const total = Number(countRows[0].total);

  const [rows] = await pool.query<DbRow[]>(
    `SELECT m.movement_id, m.product_id, p.product_name, p.unit,
            m.movement_type, m.qty_change, m.stock_before, m.stock_after,
            m.ref_type, m.ref_id, m.reason, m.created_at,
            u.full_name AS created_by_name
     FROM inventory_movements m
     JOIN products p ON p.product_id = m.product_id
     LEFT JOIN users u ON u.user_id = m.created_by
     ${whereSql}
     ORDER BY m.created_at DESC, m.movement_id DESC
     LIMIT ? OFFSET ?`,
    [...args, params.limit, params.offset],
  );

  return buildPaginated(rows, total, params.page, params.limit);
}
