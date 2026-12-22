import { pool, withTransaction, DbRow, DbResult } from '../config/db';
import { Errors } from '../utils/errors';
import { buildPaginated, PaginationParams } from '../utils/pagination';
import { round2, round3, toDateStr } from '../utils/dates';
import { logInventoryMovement } from '../utils/audit';

export async function listSales(
  params: PaginationParams,
  filters: { saleType?: 'WALKIN' | 'ADDITIONAL'; customerId?: number; from?: string; to?: string },
) {
  const where: string[] = [];
  const args: unknown[] = [];

  if (params.search) {
    where.push('(c.full_name LIKE ? OR CAST(sa.sale_id AS CHAR) LIKE ?)');
    args.push(`%${params.search}%`, `%${params.search}%`);
  }
  if (filters.saleType) {
    where.push('sa.sale_type = ?');
    args.push(filters.saleType);
  }
  if (filters.customerId) {
    where.push('sa.customer_id = ?');
    args.push(filters.customerId);
  }
  if (filters.from) {
    where.push('sa.sale_date >= ?');
    args.push(filters.from);
  }
  if (filters.to) {
    where.push('sa.sale_date <= ?');
    args.push(filters.to);
  }
  const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

  const [countRows] = await pool.query<DbRow[]>(
    `SELECT COUNT(*) AS total
     FROM sales sa
     LEFT JOIN customers c ON c.customer_id = sa.customer_id
     ${whereSql}`,
    args,
  );
  const total = Number(countRows[0].total);

  const [rows] = await pool.query<DbRow[]>(
    `SELECT sa.sale_id, sa.sale_type, sa.customer_id, c.full_name AS customer_name,
            sa.sale_date, sa.discount, sa.payment_method, sa.created_at,
            u.full_name AS created_by_name,
            COALESCE(si.subtotal, 0) AS subtotal,
            ROUND(COALESCE(si.subtotal, 0) - sa.discount, 2) AS net_total,
            COALESCE(si.item_count, 0) AS item_count
     FROM sales sa
     LEFT JOIN customers c ON c.customer_id = sa.customer_id
     LEFT JOIN users u ON u.user_id = sa.created_by
     LEFT JOIN (
       SELECT sale_id, SUM(quantity * unit_price) AS subtotal, COUNT(*) AS item_count
       FROM sale_items
       GROUP BY sale_id
     ) si ON si.sale_id = sa.sale_id
     ${whereSql}
     ORDER BY ${params.sortBy} ${params.sortDir}
     LIMIT ? OFFSET ?`,
    [...args, params.limit, params.offset],
  );

  return buildPaginated(rows, total, params.page, params.limit);
}

export async function getSaleById(saleId: number) {
  const [rows] = await pool.query<DbRow[]>(
    `SELECT sa.*, c.full_name AS customer_name, c.phone AS customer_phone, c.address AS customer_address,
            u.full_name AS created_by_name
     FROM sales sa
     LEFT JOIN customers c ON c.customer_id = sa.customer_id
     LEFT JOIN users u ON u.user_id = sa.created_by
     WHERE sa.sale_id = ?`,
    [saleId],
  );
  if (!rows[0]) throw Errors.notFound('Sale not found');

  const [items] = await pool.query<DbRow[]>(
    `SELECT si.item_id, si.product_id, p.product_name, p.unit,
            si.quantity, si.unit_price, ROUND(si.quantity * si.unit_price, 2) AS line_total
     FROM sale_items si
     JOIN products p ON p.product_id = si.product_id
     WHERE si.sale_id = ?
     ORDER BY si.item_id ASC`,
    [saleId],
  );

  const subtotal = round2(items.reduce((sum, i) => sum + Number(i.line_total), 0));
  const discount = round2(Number(rows[0].discount));
  return {
    ...rows[0],
    subtotal,
    net_total: round2(subtotal - discount),
    items,
  };
}

/**
 * Create a WALKIN or ADDITIONAL sale inside a single atomic DB transaction.
 * Business Rules:
 * - WALKIN sales must have customer_id = NULL.
 * - ADDITIONAL sales require an existing ACTIVE customer_id.
 * - unit_price is always copied from the product's current selling_price (server-authoritative).
 * - Discount cannot exceed the sale subtotal.
 * - Stock is checked with FOR UPDATE row locks; overselling is rejected and rolled back.
 * - Each sale line deducts stock and records an inventory_movements row.
 */
export async function createSale(
  input: {
    sale_type: 'WALKIN' | 'ADDITIONAL';
    customer_id?: number | null;
    sale_date?: string;
    discount: number;
    payment_method?: 'CASH' | 'CARD' | 'MOBILE' | 'BANK' | null;
    items: { product_id: number; quantity: number }[];
  },
  actorId: number,
) {
  const saleId = await withTransaction(async (conn) => {
    const saleDate = input.sale_date ?? toDateStr(new Date());

    if (input.sale_type === 'WALKIN' && input.customer_id) {
      throw Errors.badRequest('Walk-in sales cannot be attached to a customer');
    }

    if (input.sale_type === 'ADDITIONAL') {
      if (!input.customer_id) {
        throw Errors.badRequest('Customer is required for additional purchases');
      }
      const [custRows] = await conn.query<DbRow[]>(
        'SELECT customer_id, full_name, status FROM customers WHERE customer_id = ?',
        [input.customer_id],
      );
      const customer = custRows[0];
      if (!customer) throw Errors.notFound('Customer not found');
      if (customer.status !== 'ACTIVE') {
        throw Errors.badRequest(
          `Cannot record additional purchase for ${customer.full_name} because their status is ${customer.status}. Only ACTIVE customers can make additional purchases.`,
        );
      }
    }

    // Merge duplicate product lines so stock check is accurate
    const merged = new Map<number, number>();
    for (const item of input.items) {
      merged.set(item.product_id, round3((merged.get(item.product_id) ?? 0) + item.quantity));
    }

    const lockedLines: {
      productId: number;
      productName: string;
      qty: number;
      unitPrice: number;
      stockBefore: number;
    }[] = [];

    let subtotal = 0;
    for (const [productId, qty] of merged.entries()) {
      const [prodRows] = await conn.query<DbRow[]>(
        'SELECT product_id, product_name, selling_price, stock_qty, is_active FROM products WHERE product_id = ? FOR UPDATE',
        [productId],
      );
      const prod = prodRows[0];
      if (!prod) throw Errors.notFound(`Product ID ${productId} not found`);
      if (!prod.is_active) {
        throw Errors.badRequest(`${prod.product_name} is inactive and cannot be sold`);
      }

      const available = round3(Number(prod.stock_qty));
      if (available < qty) {
        throw Errors.insufficientStock(String(prod.product_name), available, qty);
      }

      const unitPrice = round2(Number(prod.selling_price));
      subtotal = round2(subtotal + qty * unitPrice);
      lockedLines.push({
        productId,
        productName: String(prod.product_name),
        qty,
        unitPrice,
        stockBefore: available,
      });
    }

    const discount = round2(input.discount);
    if (discount > subtotal) {
      throw Errors.badRequest(
        `Discount (Rs ${discount}) cannot exceed sale subtotal (Rs ${subtotal})`,
      );
    }

    const paymentMethod =
      input.sale_type === 'WALKIN' ? input.payment_method ?? 'CASH' : null;

    const [sRes] = await conn.execute<DbResult>(
      `INSERT INTO sales (sale_type, customer_id, sale_date, discount, payment_method, created_by)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        input.sale_type,
        input.sale_type === 'ADDITIONAL' ? (input.customer_id ?? null) : null,
        saleDate,
        discount,
        paymentMethod,
        actorId,
      ],
    );
    const newSaleId = sRes.insertId;

    for (const line of lockedLines) {
      await conn.execute(
        `INSERT INTO sale_items (sale_id, product_id, quantity, unit_price)
         VALUES (?, ?, ?, ?)`,
        [newSaleId, line.productId, line.qty, line.unitPrice],
      );
      const stockAfter = round3(line.stockBefore - line.qty);
      await conn.execute('UPDATE products SET stock_qty = ? WHERE product_id = ?', [
        stockAfter,
        line.productId,
      ]);

      await logInventoryMovement(conn, {
        productId: line.productId,
        movementType: 'SALE',
        qtyChange: -line.qty,
        stockBefore: line.stockBefore,
        stockAfter,
        refType: input.sale_type === 'WALKIN' ? 'WALKIN_SALE' : 'ADDITIONAL_SALE',
        refId: newSaleId,
        reason: `${input.sale_type} sale #${newSaleId}`,
        createdBy: actorId,
      });
    }

    return newSaleId;
  });

  return getSaleById(saleId);
}
