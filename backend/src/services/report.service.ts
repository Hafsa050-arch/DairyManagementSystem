import { pool, DbRow } from '../config/db';
import { addMonths, round2, toDateStr, toMonthEnd, toMonthStart } from '../utils/dates';
import { computeProfitLoss } from './dashboard.service';

export async function reportTodaySales(date?: string) {
  const targetDate = date ?? toDateStr(new Date());
  const [rows] = await pool.query<DbRow[]>(
    `SELECT sa.sale_id, sa.sale_type, COALESCE(c.full_name, 'Walk-in Customer') AS customer_name,
            sa.sale_date, sa.payment_method,
            ROUND(COALESCE(SUM(si.quantity * si.unit_price), 0), 2) AS subtotal,
            sa.discount,
            ROUND(COALESCE(SUM(si.quantity * si.unit_price), 0) - sa.discount, 2) AS net_total
     FROM sales sa
     LEFT JOIN customers c ON c.customer_id = sa.customer_id
     LEFT JOIN sale_items si ON si.sale_id = sa.sale_id
     WHERE sa.sale_date = ?
     GROUP BY sa.sale_id, sa.sale_type, c.full_name, sa.sale_date, sa.payment_method, sa.discount
     ORDER BY sa.sale_id DESC`,
    [targetDate],
  );
  const totalSales = round2(rows.reduce((s, r) => s + Number(r.net_total), 0));
  return { date: targetDate, total_sales: totalSales, count: rows.length, rows };
}

export async function reportProductSales(from?: string, to?: string) {
  const end = to ?? toDateStr(new Date());
  const start = from ?? toMonthStart(end);

  const [rows] = await pool.query<DbRow[]>(
    `SELECT p.product_id, p.product_name, c.category_name, p.unit,
            ROUND(SUM(t.qty), 3) AS total_qty,
            ROUND(SUM(t.revenue), 2) AS total_revenue,
            ROUND(SUM(t.qty * p.cost_price), 2) AS total_cost,
            ROUND(SUM(t.revenue) - SUM(t.qty * p.cost_price), 2) AS gross_profit
     FROM (
       SELECT si.product_id, si.quantity AS qty, si.quantity * si.unit_price AS revenue
       FROM sales sa
       JOIN sale_items si ON si.sale_id = sa.sale_id
       WHERE sa.sale_date BETWEEN ? AND ?
       UNION ALL
       SELECT di.product_id, di.quantity AS qty, di.quantity * di.unit_price AS revenue
       FROM deliveries d
       JOIN delivery_items di ON di.delivery_id = d.delivery_id
       WHERE d.status = 'DELIVERED' AND d.delivery_date BETWEEN ? AND ?
     ) t
     JOIN products p ON p.product_id = t.product_id
     JOIN categories c ON c.category_id = p.category_id
     GROUP BY p.product_id, p.product_name, c.category_name, p.unit
     ORDER BY total_revenue DESC`,
    [start, end, start, end],
  );

  return {
    from: start,
    to: end,
    total_revenue: round2(rows.reduce((s, r) => s + Number(r.total_revenue), 0)),
    rows,
  };
}

export async function reportMonthlyRevenue(monthsCount = 6) {
  const currentMonth = toMonthStart(toDateStr(new Date()));
  const rows = [];
  for (let i = monthsCount - 1; i >= 0; i--) {
    const mStart = addMonths(currentMonth, -i);
    const mEnd = toMonthEnd(mStart);
    const pnl = await computeProfitLoss(mStart, mEnd);
    rows.push({
      month: mStart.slice(0, 7),
      delivery_revenue: pnl.delivery_revenue,
      walkin_revenue: pnl.walkin_revenue,
      additional_revenue: pnl.additional_revenue,
      discounts: pnl.discounts,
      delivery_fees: pnl.delivery_fees,
      total_revenue: pnl.total_revenue,
      total_cogs: pnl.total_cogs,
      total_expenses: pnl.total_expenses,
      net_profit: pnl.net_profit,
    });
  }
  return { rows };
}

export async function reportSuppliers() {
  const [rows] = await pool.query<DbRow[]>(
    `SELECT s.supplier_id, s.supplier_name, s.phone, s.city,
            COUNT(DISTINCT pu.purchase_id) AS purchase_count,
            ROUND(COALESCE(SUM(pi_sum.amount), 0), 2) AS total_purchased,
            ROUND(COALESCE(SUM(pu.paid_amount), 0), 2) AS total_paid,
            ROUND(COALESCE(SUM(pi_sum.amount), 0) - COALESCE(SUM(pu.paid_amount), 0), 2) AS payable_balance
     FROM suppliers s
     LEFT JOIN purchases pu ON pu.supplier_id = s.supplier_id
     LEFT JOIN (
       SELECT purchase_id, SUM(quantity * unit_cost) AS amount
       FROM purchase_items
       GROUP BY purchase_id
     ) pi_sum ON pi_sum.purchase_id = pu.purchase_id
     GROUP BY s.supplier_id, s.supplier_name, s.phone, s.city
     ORDER BY total_purchased DESC`,
  );
  return { rows };
}

export async function reportInventory() {
  const [rows] = await pool.query<DbRow[]>(
    `SELECT p.product_id, p.product_name, c.category_name, p.unit,
            p.stock_qty, p.reorder_level, p.cost_price, p.selling_price,
            ROUND(p.stock_qty * p.cost_price, 2) AS stock_value,
            CASE
              WHEN p.stock_qty <= 0 THEN 'OUT'
              WHEN p.stock_qty <= p.reorder_level THEN 'LOW'
              ELSE 'OK'
            END AS status
     FROM products p
     JOIN categories c ON c.category_id = p.category_id
     ORDER BY c.category_name ASC, p.product_name ASC`,
  );
  const totalValue = round2(rows.reduce((s, r) => s + Number(r.stock_value), 0));
  return { total_stock_value: totalValue, rows };
}

export async function reportPendingPayments() {
  const [rows] = await pool.query<DbRow[]>(
    `SELECT b.bill_id, c.full_name AS customer_name, c.phone,
            b.bill_month, b.total_amount, b.paid_amount,
            ROUND(b.total_amount - b.paid_amount, 2) AS balance,
            b.status,
            GREATEST(0, DATEDIFF(CURDATE(), LAST_DAY(b.bill_month))) AS days_overdue
     FROM bills b
     JOIN customers c ON c.customer_id = b.customer_id
     WHERE b.status IN ('UNPAID','PARTIAL')
     ORDER BY days_overdue DESC, balance DESC`,
  );
  const totalPending = round2(rows.reduce((s, r) => s + Number(r.balance), 0));
  return { total_pending: totalPending, rows };
}

export async function reportCustomerPurchases(from?: string, to?: string) {
  const end = to ?? toDateStr(new Date());
  const start = from ?? addMonths(toMonthStart(end), -2);

  const [rows] = await pool.query<DbRow[]>(
    `SELECT c.customer_id, c.full_name, c.phone, c.customer_type,
            COUNT(DISTINCT sa.sale_id) AS additional_orders,
            ROUND(COALESCE(SUM(si.quantity * si.unit_price), 0), 2) AS gross_amount,
            ROUND(COALESCE((
              SELECT SUM(s2.discount) FROM sales s2
              WHERE s2.sale_type = 'ADDITIONAL' AND s2.customer_id = c.customer_id
                AND s2.sale_date BETWEEN ? AND ?
            ), 0), 2) AS total_discount,
            ROUND(COALESCE(SUM(si.quantity * si.unit_price), 0) - COALESCE((
              SELECT SUM(s2.discount) FROM sales s2
              WHERE s2.sale_type = 'ADDITIONAL' AND s2.customer_id = c.customer_id
                AND s2.sale_date BETWEEN ? AND ?
            ), 0), 2) AS net_additional_spent
     FROM customers c
     LEFT JOIN sales sa ON sa.customer_id = c.customer_id AND sa.sale_type = 'ADDITIONAL'
       AND sa.sale_date BETWEEN ? AND ?
     LEFT JOIN sale_items si ON si.sale_id = sa.sale_id
     GROUP BY c.customer_id, c.full_name, c.phone, c.customer_type
     HAVING additional_orders > 0
     ORDER BY net_additional_spent DESC`,
    [start, end, start, end, start, end],
  );
  return { from: start, to: end, rows };
}

export async function reportCustomerPerformance(month?: string) {
  const mStart = month ? toMonthStart(month) : addMonths(toMonthStart(toDateStr(new Date())), -1);
  const [rows] = await pool.query<DbRow[]>(
    `SELECT c.customer_id, c.full_name, c.phone,
            b.bill_month, b.total_amount, b.paid_amount,
            ROUND(b.total_amount - b.paid_amount, 2) AS balance,
            b.status,
            ROUND(100 * b.paid_amount / NULLIF(b.total_amount, 0), 1) AS payment_ratio
     FROM bills b
     JOIN customers c ON c.customer_id = b.customer_id
     WHERE b.bill_month = ?
     ORDER BY b.total_amount DESC`,
    [mStart],
  );
  return { month: mStart.slice(0, 7), rows };
}

export async function reportDeliveryTracking(from?: string, to?: string) {
  const end = to ?? toDateStr(new Date());
  const start = from ?? toMonthStart(end);
  const [rows] = await pool.query<DbRow[]>(
    `SELECT d.delivery_id, d.delivery_date, c.full_name AS customer_name, c.address,
            pl.plan_name, COALESCE(u.full_name, 'Unassigned') AS rider_name,
            d.status, d.actual_time, d.remarks
     FROM deliveries d
     JOIN subscriptions s ON s.subscription_id = d.subscription_id
     JOIN customers c ON c.customer_id = s.customer_id
     JOIN plans pl ON pl.plan_id = s.plan_id
     LEFT JOIN users u ON u.user_id = d.delivery_user_id
     WHERE d.delivery_date BETWEEN ? AND ?
     ORDER BY d.delivery_date DESC, c.full_name ASC`,
    [start, end],
  );
  return { from: start, to: end, rows };
}

export async function reportProfitLoss(from?: string, to?: string) {
  const end = to ?? toDateStr(new Date());
  const start = from ?? toMonthStart(end);
  const summary = await computeProfitLoss(start, end);
  const [expenseBreakdown] = await pool.query<DbRow[]>(
    `SELECT category, ROUND(SUM(amount), 2) AS amount
     FROM expenses
     WHERE expense_date BETWEEN ? AND ?
     GROUP BY category
     ORDER BY amount DESC`,
    [start, end],
  );
  return {
    ...summary,
    expense_breakdown: expenseBreakdown,
    rows: [
      { item: 'Delivered Subscription Revenue', amount: summary.delivery_revenue },
      { item: 'Walk-in Sales Revenue', amount: summary.walkin_revenue },
      { item: 'Additional Purchases Revenue', amount: summary.additional_revenue },
      { item: 'Less: Discounts', amount: -summary.discounts },
      { item: 'Plus: Plan Delivery Fees', amount: summary.delivery_fees },
      { item: 'Total Revenue', amount: summary.total_revenue },
      { item: 'Less: Cost of Goods Sold (COGS)', amount: -summary.total_cogs },
      { item: 'Gross Profit', amount: summary.gross_profit },
      { item: 'Less: Operating Expenses', amount: -summary.total_expenses },
      { item: 'Net Profit', amount: summary.net_profit },
    ],
  };
}
