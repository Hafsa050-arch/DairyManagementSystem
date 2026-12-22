import { pool, withTransaction, DbRow, DbResult } from '../config/db';
import { Errors } from '../utils/errors';
import { buildPaginated, PaginationParams } from '../utils/pagination';
import { logAudit } from '../utils/audit';

// --- Categories ---
export async function listCategories() {
  const [rows] = await pool.query<DbRow[]>(
    `SELECT c.category_id, c.category_name,
            COUNT(p.product_id) AS product_count
     FROM categories c
     LEFT JOIN products p ON p.category_id = c.category_id
     GROUP BY c.category_id, c.category_name
     ORDER BY c.category_name ASC`,
  );
  return rows;
}

export async function createCategory(categoryName: string) {
  const [res] = await pool.execute<DbResult>(
    'INSERT INTO categories (category_name) VALUES (?)',
    [categoryName.trim()],
  );
  const [rows] = await pool.query<DbRow[]>('SELECT * FROM categories WHERE category_id = ?', [
    res.insertId,
  ]);
  return rows[0];
}

export async function updateCategory(categoryId: number, categoryName: string) {
  const [existing] = await pool.query<DbRow[]>(
    'SELECT * FROM categories WHERE category_id = ?',
    [categoryId],
  );
  if (!existing[0]) throw Errors.notFound('Category not found');

  await pool.execute('UPDATE categories SET category_name = ? WHERE category_id = ?', [
    categoryName.trim(),
    categoryId,
  ]);
  const [rows] = await pool.query<DbRow[]>('SELECT * FROM categories WHERE category_id = ?', [
    categoryId,
  ]);
  return rows[0];
}

export async function deleteCategory(categoryId: number) {
  const [res] = await pool.execute<DbResult>('DELETE FROM categories WHERE category_id = ?', [
    categoryId,
  ]);
  if (res.affectedRows === 0) throw Errors.notFound('Category not found');
}

// --- Products ---
export async function listProducts(
  params: PaginationParams,
  filters: { categoryId?: number; activeOnly?: boolean },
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
  if (filters.activeOnly) {
    where.push('p.is_active = TRUE');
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
    `SELECT p.product_id, p.category_id, c.category_name, p.product_name, p.unit,
            p.selling_price, p.cost_price, p.reorder_level, p.stock_qty, p.is_active,
            CASE
              WHEN p.stock_qty <= 0 THEN 'OUT'
              WHEN p.stock_qty <= p.reorder_level THEN 'LOW'
              ELSE 'OK'
            END AS stock_status,
            p.created_at
     FROM products p
     JOIN categories c ON c.category_id = p.category_id
     ${whereSql}
     ORDER BY ${params.sortBy} ${params.sortDir}
     LIMIT ? OFFSET ?`,
    [...args, params.limit, params.offset],
  );

  return buildPaginated(rows, total, params.page, params.limit);
}

export async function getProductById(productId: number) {
  const [rows] = await pool.query<DbRow[]>(
    `SELECT p.*, c.category_name
     FROM products p
     JOIN categories c ON c.category_id = p.category_id
     WHERE p.product_id = ?`,
    [productId],
  );
  if (!rows[0]) throw Errors.notFound('Product not found');
  return rows[0];
}

export async function createProduct(
  input: {
    category_id: number;
    product_name: string;
    unit: 'LITRE' | 'KG' | 'PIECE' | 'PACK';
    selling_price: number;
    cost_price: number;
    reorder_level: number;
  },
  actorId: number,
) {
  const [res] = await pool.execute<DbResult>(
    `INSERT INTO products (category_id, product_name, unit, selling_price, cost_price, reorder_level, stock_qty, is_active)
     VALUES (?, ?, ?, ?, ?, ?, 0, TRUE)`,
    [
      input.category_id,
      input.product_name.trim(),
      input.unit,
      input.selling_price,
      input.cost_price,
      input.reorder_level,
    ],
  );

  await logAudit(pool, {
    userId: actorId,
    action: 'PRODUCT_CREATED',
    entityType: 'PRODUCT',
    entityId: res.insertId,
    details: input as unknown as Record<string, unknown>,
  });

  return getProductById(res.insertId);
}

/**
 * Update a product inside a DB transaction.
 * Business Rule: Changing selling_price automatically writes a row to price_history
 * and creates an audit log entry.
 */
export async function updateProduct(
  productId: number,
  input: {
    category_id?: number;
    product_name?: string;
    unit?: 'LITRE' | 'KG' | 'PIECE' | 'PACK';
    selling_price?: number;
    cost_price?: number;
    reorder_level?: number;
    is_active?: boolean;
  },
  actorId: number,
) {
  return withTransaction(async (conn) => {
    const [existingRows] = await conn.query<DbRow[]>(
      'SELECT * FROM products WHERE product_id = ? FOR UPDATE',
      [productId],
    );
    const existing = existingRows[0];
    if (!existing) throw Errors.notFound('Product not found');

    const updates: string[] = [];
    const args: Array<string | number | boolean | null> = [];

    if (input.category_id !== undefined) {
      updates.push('category_id = ?');
      args.push(input.category_id);
    }
    if (input.product_name !== undefined) {
      updates.push('product_name = ?');
      args.push(input.product_name.trim());
    }
    if (input.unit !== undefined) {
      updates.push('unit = ?');
      args.push(input.unit);
    }
    if (input.selling_price !== undefined) {
      updates.push('selling_price = ?');
      args.push(input.selling_price);
    }
    if (input.cost_price !== undefined) {
      updates.push('cost_price = ?');
      args.push(input.cost_price);
    }
    if (input.reorder_level !== undefined) {
      updates.push('reorder_level = ?');
      args.push(input.reorder_level);
    }
    if (input.is_active !== undefined) {
      updates.push('is_active = ?');
      args.push(input.is_active);
    }

    if (updates.length > 0) {
      await conn.execute(`UPDATE products SET ${updates.join(', ')} WHERE product_id = ?`, [
        ...args,
        productId,
      ]);
    }

    // Track price change history whenever selling_price changes
    const oldPrice = Number(existing.selling_price);
    if (input.selling_price !== undefined && Number(input.selling_price) !== oldPrice) {
      await conn.execute(
        `INSERT INTO price_history (product_id, old_price, new_price, changed_on, changed_by)
         VALUES (?, ?, ?, NOW(), ?)`,
        [productId, oldPrice, input.selling_price, actorId],
      );
      await logAudit(conn, {
        userId: actorId,
        action: 'PRICE_CHANGED',
        entityType: 'PRODUCT',
        entityId: productId,
        details: {
          product_name: existing.product_name,
          old_price: oldPrice,
          new_price: input.selling_price,
        },
      });
    }

    const [updatedRows] = await conn.query<DbRow[]>(
      `SELECT p.*, c.category_name
       FROM products p
       JOIN categories c ON c.category_id = p.category_id
       WHERE p.product_id = ?`,
      [productId],
    );
    return updatedRows[0];
  });
}

export async function getProductPriceHistory(productId?: number) {
  const where = productId ? 'WHERE ph.product_id = ?' : '';
  const args = productId ? [productId] : [];
  const [rows] = await pool.query<DbRow[]>(
    `SELECT ph.history_id, ph.product_id, p.product_name, c.category_name,
            ph.old_price, ph.new_price, ph.changed_on,
            u.full_name AS changed_by_name
     FROM price_history ph
     JOIN products p ON p.product_id = ph.product_id
     JOIN categories c ON c.category_id = p.category_id
     LEFT JOIN users u ON u.user_id = ph.changed_by
     ${where}
     ORDER BY ph.changed_on DESC, ph.history_id DESC
     LIMIT 200`,
    args,
  );
  return rows;
}

// --- Suppliers ---
export async function listSuppliers(params: PaginationParams) {
  const where = params.search ? 'WHERE (s.supplier_name LIKE ? OR s.phone LIKE ? OR s.city LIKE ?)' : '';
  const args = params.search
    ? [`%${params.search}%`, `%${params.search}%`, `%${params.search}%`]
    : [];

  const [countRows] = await pool.query<DbRow[]>(
    `SELECT COUNT(*) AS total FROM suppliers s ${where}`,
    args,
  );
  const total = Number(countRows[0].total);

  const [rows] = await pool.query<DbRow[]>(
    `SELECT s.supplier_id, s.supplier_name, s.phone, s.city, s.created_at,
            COALESCE(pt.purchase_count, 0) AS purchase_count,
            COALESCE(pt.total_purchased, 0) AS total_purchased,
            COALESCE(pt.total_paid, 0) AS total_paid,
            COALESCE(pt.total_purchased, 0) - COALESCE(pt.total_paid, 0) AS payable_balance
     FROM suppliers s
     LEFT JOIN (
       SELECT pu.supplier_id,
              COUNT(DISTINCT pu.purchase_id) AS purchase_count,
              SUM(COALESCE(pi_sum.amount, 0)) AS total_purchased,
              SUM(pu.paid_amount) AS total_paid
       FROM purchases pu
       LEFT JOIN (
         SELECT purchase_id, SUM(quantity * unit_cost) AS amount
         FROM purchase_items
         GROUP BY purchase_id
       ) pi_sum ON pi_sum.purchase_id = pu.purchase_id
       GROUP BY pu.supplier_id
     ) pt ON pt.supplier_id = s.supplier_id
     ${where}
     ORDER BY ${params.sortBy} ${params.sortDir}
     LIMIT ? OFFSET ?`,
    [...args, params.limit, params.offset],
  );

  return buildPaginated(rows, total, params.page, params.limit);
}

export async function createSupplier(input: {
  supplier_name: string;
  phone: string;
  city?: string | null;
}) {
  const [res] = await pool.execute<DbResult>(
    'INSERT INTO suppliers (supplier_name, phone, city) VALUES (?, ?, ?)',
    [input.supplier_name.trim(), input.phone.trim(), input.city?.trim() || null],
  );
  const [rows] = await pool.query<DbRow[]>('SELECT * FROM suppliers WHERE supplier_id = ?', [
    res.insertId,
  ]);
  return rows[0];
}

export async function updateSupplier(
  supplierId: number,
  input: { supplier_name?: string; phone?: string; city?: string | null },
) {
  const [existing] = await pool.query<DbRow[]>('SELECT * FROM suppliers WHERE supplier_id = ?', [
    supplierId,
  ]);
  if (!existing[0]) throw Errors.notFound('Supplier not found');

  const updates: string[] = [];
  const args: Array<string | number | boolean | null> = [];
  if (input.supplier_name !== undefined) {
    updates.push('supplier_name = ?');
    args.push(input.supplier_name.trim());
  }
  if (input.phone !== undefined) {
    updates.push('phone = ?');
    args.push(input.phone.trim());
  }
  if (input.city !== undefined) {
    updates.push('city = ?');
    args.push(input.city?.trim() || null);
  }
  if (updates.length > 0) {
    await pool.execute(`UPDATE suppliers SET ${updates.join(', ')} WHERE supplier_id = ?`, [
      ...args,
      supplierId,
    ]);
  }
  const [rows] = await pool.query<DbRow[]>('SELECT * FROM suppliers WHERE supplier_id = ?', [
    supplierId,
  ]);
  return rows[0];
}

export async function deleteSupplier(supplierId: number) {
  const [res] = await pool.execute<DbResult>('DELETE FROM suppliers WHERE supplier_id = ?', [
    supplierId,
  ]);
  if (res.affectedRows === 0) throw Errors.notFound('Supplier not found');
}
