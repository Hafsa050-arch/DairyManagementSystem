import { pool, withTransaction, DbRow, DbResult } from '../config/db';
import { Errors } from '../utils/errors';
import { buildPaginated, PaginationParams } from '../utils/pagination';
import { round2, round3 } from '../utils/dates';
import { logAudit, logInventoryMovement } from '../utils/audit';

export async function listPurchases(
  params: PaginationParams,
  filters: { supplierId?: number; from?: string; to?: string },
) {
  const where: string[] = [];
  const args: unknown[] = [];

  if (params.search) {
    where.push('(s.supplier_name LIKE ? OR pu.invoice_no LIKE ?)');
    args.push(`%${params.search}%`, `%${params.search}%`);
  }
  if (filters.supplierId) {
    where.push('pu.supplier_id = ?');
    args.push(filters.supplierId);
  }
  if (filters.from) {
    where.push('pu.purchase_date >= ?');
    args.push(filters.from);
  }
  if (filters.to) {
    where.push('pu.purchase_date <= ?');
    args.push(filters.to);
  }
  const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

  const [countRows] = await pool.query<DbRow[]>(
    `SELECT COUNT(*) AS total
     FROM purchases pu
     JOIN suppliers s ON s.supplier_id = pu.supplier_id
     ${whereSql}`,
    args,
  );
  const total = Number(countRows[0].total);

  const [rows] = await pool.query<DbRow[]>(
    `SELECT pu.purchase_id, pu.supplier_id, s.supplier_name, pu.purchase_date,
            pu.invoice_no, pu.notes, pu.paid_amount,
            COALESCE(pi.total_amount, 0) AS total_amount,
            COALESCE(pi.total_amount, 0) - pu.paid_amount AS payable_amount,
            COALESCE(pi.item_count, 0) AS item_count,
            pu.created_at
     FROM purchases pu
     JOIN suppliers s ON s.supplier_id = pu.supplier_id
     LEFT JOIN (
       SELECT purchase_id, SUM(quantity * unit_cost) AS total_amount, COUNT(*) AS item_count
       FROM purchase_items
       GROUP BY purchase_id
     ) pi ON pi.purchase_id = pu.purchase_id
     ${whereSql}
     ORDER BY ${params.sortBy} ${params.sortDir}
     LIMIT ? OFFSET ?`,
    [...args, params.limit, params.offset],
  );

  return buildPaginated(rows, total, params.page, params.limit);
}

export async function getPurchaseById(purchaseId: number) {
  const [rows] = await pool.query<DbRow[]>(
    `SELECT pu.*, s.supplier_name, s.phone AS supplier_phone, s.city AS supplier_city
     FROM purchases pu
     JOIN suppliers s ON s.supplier_id = pu.supplier_id
     WHERE pu.purchase_id = ?`,
    [purchaseId],
  );
  if (!rows[0]) throw Errors.notFound('Purchase not found');

  const [items] = await pool.query<DbRow[]>(
    `SELECT pi.item_id, pi.product_id, p.product_name, p.unit,
            pi.quantity, pi.unit_cost, (pi.quantity * pi.unit_cost) AS line_total
     FROM purchase_items pi
     JOIN products p ON p.product_id = pi.product_id
     WHERE pi.purchase_id = ?
     ORDER BY pi.item_id ASC`,
    [purchaseId],
  );

  const totalAmount = round2(items.reduce((acc, i) => acc + Number(i.line_total), 0));
  return {
    ...rows[0],
    total_amount: totalAmount,
    payable_amount: round2(totalAmount - Number(rows[0].paid_amount)),
    items,
  };
}

/**
 * Create a purchase with line items in a single atomic transaction.
 * Business Rule: Each purchase line increases product.stock_qty, updates product.cost_price,
 * and writes an entry to inventory_movements.
 */
export async function createPurchase(
  input: {
    supplier_id: number;
    purchase_date: string;
    paid_amount: number;
    invoice_no?: string | null;
    notes?: string | null;
    items: { product_id: number; quantity: number; unit_cost: number }[];
  },
  actorId: number,
) {
  const purchaseId = await withTransaction(async (conn) => {
    const [supRows] = await conn.query<DbRow[]>(
      'SELECT supplier_id FROM suppliers WHERE supplier_id = ?',
      [input.supplier_id],
    );
    if (!supRows[0]) throw Errors.notFound('Supplier not found');

    const totalAmount = round2(
      input.items.reduce((sum, item) => sum + item.quantity * item.unit_cost, 0),
    );
    if (input.paid_amount > totalAmount) {
      throw Errors.badRequest(
        `Paid amount (Rs ${input.paid_amount}) cannot exceed purchase total (Rs ${totalAmount})`,
      );
    }

    const [pRes] = await conn.execute<DbResult>(
      `INSERT INTO purchases (supplier_id, purchase_date, paid_amount, invoice_no, notes)
       VALUES (?, ?, ?, ?, ?)`,
      [
        input.supplier_id,
        input.purchase_date,
        round2(input.paid_amount),
        input.invoice_no?.trim() || null,
        input.notes?.trim() || null,
      ],
    );
    const newPurchaseId = pRes.insertId;

    for (const item of input.items) {
      const [prodRows] = await conn.query<DbRow[]>(
        'SELECT product_id, product_name, stock_qty FROM products WHERE product_id = ? FOR UPDATE',
        [item.product_id],
      );
      const prod = prodRows[0];
      if (!prod) throw Errors.notFound(`Product ID ${item.product_id} not found`);

      const stockBefore = round3(Number(prod.stock_qty));
      const qty = round3(item.quantity);
      const stockAfter = round3(stockBefore + qty);

      await conn.execute(
        `INSERT INTO purchase_items (purchase_id, product_id, quantity, unit_cost)
         VALUES (?, ?, ?, ?)`,
        [newPurchaseId, item.product_id, qty, round2(item.unit_cost)],
      );

      // Update stock and latest cost price
      await conn.execute(
        'UPDATE products SET stock_qty = ?, cost_price = ? WHERE product_id = ?',
        [stockAfter, round2(item.unit_cost), item.product_id],
      );

      await logInventoryMovement(conn, {
        productId: item.product_id,
        movementType: 'PURCHASE',
        qtyChange: qty,
        stockBefore,
        stockAfter,
        refType: 'PURCHASE',
        refId: newPurchaseId,
        reason: input.invoice_no ? `Purchase invoice ${input.invoice_no}` : `Purchase #${newPurchaseId}`,
        createdBy: actorId,
      });
    }

    await logAudit(conn, {
      userId: actorId,
      action: 'PURCHASE_CREATED',
      entityType: 'PURCHASE',
      entityId: newPurchaseId,
      details: { supplier_id: input.supplier_id, total_amount: totalAmount, paid_amount: input.paid_amount },
    });

    return newPurchaseId;
  });

  return getPurchaseById(purchaseId);
}
