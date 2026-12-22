import { pool, DbRow } from '../config/db';
import { addDays, addMonths, round2, toDateStr, toMonthEnd, toMonthStart } from '../utils/dates';

/**
 * Compute exact Profit & Loss for a date range.
 * Formula:
 *   Revenue = delivered subscription lines + walk-in sales + additional sales - discounts + delivery fees
 *   COGS    = quantity * product.cost_price (for delivered subscription lines + all sales lines)
 *   Profit  = Revenue - COGS - Expenses
 */
export async function computeProfitLoss(fromDate: string, toDate: string) {
  const [delivRows] = await pool.query<DbRow[]>(
    `SELECT
       COALESCE(SUM(di.quantity * di.unit_price), 0) AS revenue,
       COALESCE(SUM(di.quantity * p.cost_price), 0) AS cogs
     FROM deliveries d
     JOIN delivery_items di ON di.delivery_id = d.delivery_id
     JOIN products p ON p.product_id = di.product_id
     WHERE d.status = 'DELIVERED'
       AND d.delivery_date BETWEEN ? AND ?`,
    [fromDate, toDate],
  );

  const [saleRows] = await pool.query<DbRow[]>(
    `SELECT
       sa.sale_type,
       COALESCE(SUM(si.quantity * si.unit_price), 0) AS gross,
       COALESCE(SUM(si.quantity * p.cost_price), 0) AS cogs
     FROM sales sa
     JOIN sale_items si ON si.sale_id = sa.sale_id
     JOIN products p ON p.product_id = si.product_id
     WHERE sa.sale_date BETWEEN ? AND ?
     GROUP BY sa.sale_type`,
    [fromDate, toDate],
  );

  const [discountRows] = await pool.query<DbRow[]>(
    `SELECT COALESCE(SUM(discount), 0) AS total_discounts
     FROM sales
     WHERE sale_date BETWEEN ? AND ?`,
    [fromDate, toDate],
  );

  const [feeRows] = await pool.query<DbRow[]>(
    `SELECT COALESCE(SUM(delivery_charge), 0) AS total_fees
     FROM bills
     WHERE bill_month BETWEEN ? AND ?`,
    [toMonthStart(fromDate), toMonthStart(toDate)],
  );

  const [expenseRows] = await pool.query<DbRow[]>(
    `SELECT COALESCE(SUM(amount), 0) AS total_expenses
     FROM expenses
     WHERE expense_date BETWEEN ? AND ?`,
    [fromDate, toDate],
  );

  const deliveryRevenue = round2(Number(delivRows[0]?.revenue ?? 0));
  const deliveryCogs = round2(Number(delivRows[0]?.cogs ?? 0));

  let walkinRevenue = 0;
  let walkinCogs = 0;
  let additionalRevenue = 0;
  let additionalCogs = 0;
  for (const r of saleRows) {
    if (r.sale_type === 'WALKIN') {
      walkinRevenue = round2(Number(r.gross));
      walkinCogs = round2(Number(r.cogs));
    } else {
      additionalRevenue = round2(Number(r.gross));
      additionalCogs = round2(Number(r.cogs));
    }
  }

  const discounts = round2(Number(discountRows[0]?.total_discounts ?? 0));
  const deliveryFees = round2(Number(feeRows[0]?.total_fees ?? 0));
  const expenses = round2(Number(expenseRows[0]?.total_expenses ?? 0));

  const totalRevenue = round2(
    deliveryRevenue + walkinRevenue + additionalRevenue - discounts + deliveryFees,
  );
  const totalCogs = round2(deliveryCogs + walkinCogs + additionalCogs);
  const grossProfit = round2(totalRevenue - totalCogs);
  const netProfit = round2(grossProfit - expenses);

  return {
    from: fromDate,
    to: toDate,
    delivery_revenue: deliveryRevenue,
    walkin_revenue: walkinRevenue,
    additional_revenue: additionalRevenue,
    discounts,
    delivery_fees: deliveryFees,
    total_revenue: totalRevenue,
    total_cogs: totalCogs,
    gross_profit: grossProfit,
    total_expenses: expenses,
    net_profit: netProfit,
    margin_percent: totalRevenue > 0 ? round2((netProfit / totalRevenue) * 100) : 0,
  };
}

export async function getDashboardData() {
  const today = toDateStr(new Date());
  const monthStart = toMonthStart(today);
  const monthEnd = toMonthEnd(monthStart);

  // KPIs
  const [todaySalesRows] = await pool.query<DbRow[]>(
    `SELECT COALESCE(SUM(net), 0) AS total
     FROM (
       SELECT sa.sale_id, COALESCE(SUM(si.quantity * si.unit_price), 0) - sa.discount AS net
       FROM sales sa
       LEFT JOIN sale_items si ON si.sale_id = sa.sale_id
       WHERE sa.sale_date = ?
       GROUP BY sa.sale_id, sa.discount
     ) t`,
    [today],
  );
  const [todayDelivRows] = await pool.query<DbRow[]>(
    `SELECT COALESCE(SUM(di.quantity * di.unit_price), 0) AS total
     FROM deliveries d
     JOIN delivery_items di ON di.delivery_id = d.delivery_id
     WHERE d.delivery_date = ? AND d.status = 'DELIVERED'`,
    [today],
  );
  const todaySales = round2(Number(todaySalesRows[0].total) + Number(todayDelivRows[0].total));

  const monthPnl = await computeProfitLoss(monthStart, monthEnd);

  const [outstandingRows] = await pool.query<DbRow[]>(
    `SELECT COALESCE(ROUND(SUM(total_amount - paid_amount), 2), 0) AS total
     FROM bills WHERE status IN ('UNPAID','PARTIAL')`,
  );
  const [lowStockRows] = await pool.query<DbRow[]>(
    `SELECT product_id, product_name, stock_qty, reorder_level, unit,
            CASE WHEN stock_qty <= 0 THEN 'OUT' ELSE 'LOW' END AS status
     FROM products
     WHERE is_active = TRUE AND stock_qty <= reorder_level
     ORDER BY stock_qty ASC`,
  );
  const [pendingDelivRows] = await pool.query<DbRow[]>(
    `SELECT COUNT(*) AS cnt FROM deliveries WHERE delivery_date = ? AND status = 'PENDING'`,
    [today],
  );
  const [activeSubRows] = await pool.query<DbRow[]>(
    `SELECT COUNT(*) AS cnt FROM subscriptions WHERE status = 'ACTIVE'`,
  );

  // Chart 1: Revenue vs Net Profit (last 6 months)
  const revenueVsProfit = [];
  for (let i = 5; i >= 0; i--) {
    const mStart = addMonths(monthStart, -i);
    const mEnd = toMonthEnd(mStart);
    const pnl = await computeProfitLoss(mStart, mEnd);
    const label = new Date(`${mStart}T00:00:00`).toLocaleDateString('en-US', {
      month: 'short',
      year: '2-digit',
    });
    revenueVsProfit.push({
      month: mStart.slice(0, 7),
      label,
      revenue: pnl.total_revenue,
      net_profit: pnl.net_profit,
      expenses: pnl.total_expenses,
    });
  }

  // Chart 2: Sales by category (donut, last 90 days)
  const ninetyDaysAgo = addDays(today, -90);
  const [salesByCategory] = await pool.query<DbRow[]>(
    `SELECT c.category_name AS name, ROUND(SUM(t.amount), 2) AS value
     FROM (
       SELECT p.category_id, si.quantity * si.unit_price AS amount
       FROM sales sa
       JOIN sale_items si ON si.sale_id = sa.sale_id
       JOIN products p ON p.product_id = si.product_id
       WHERE sa.sale_date >= ?
       UNION ALL
       SELECT p.category_id, di.quantity * di.unit_price AS amount
       FROM deliveries d
       JOIN delivery_items di ON di.delivery_id = d.delivery_id
       JOIN products p ON p.product_id = di.product_id
       WHERE d.status = 'DELIVERED' AND d.delivery_date >= ?
     ) t
     JOIN categories c ON c.category_id = t.category_id
     GROUP BY c.category_name
     ORDER BY value DESC`,
    [ninetyDaysAgo, ninetyDaysAgo],
  );

  // Chart 3: Daily sales last 14 days
  const fourteenDaysAgo = addDays(today, -13);
  const [dailySalesRaw] = await pool.query<DbRow[]>(
    `SELECT dt, ROUND(SUM(amt), 2) AS total
     FROM (
       SELECT sa.sale_date AS dt,
              COALESCE(SUM(si.quantity * si.unit_price), 0) - sa.discount AS amt
       FROM sales sa
       LEFT JOIN sale_items si ON si.sale_id = sa.sale_id
       WHERE sa.sale_date BETWEEN ? AND ?
       GROUP BY sa.sale_id, sa.sale_date, sa.discount
       UNION ALL
       SELECT d.delivery_date AS dt, SUM(di.quantity * di.unit_price) AS amt
       FROM deliveries d
       JOIN delivery_items di ON di.delivery_id = d.delivery_id
       WHERE d.status = 'DELIVERED' AND d.delivery_date BETWEEN ? AND ?
       GROUP BY d.delivery_date
     ) x
     GROUP BY dt
     ORDER BY dt ASC`,
    [fourteenDaysAgo, today, fourteenDaysAgo, today],
  );
  const dailySalesMap = new Map(dailySalesRaw.map((r) => [String(r.dt).slice(0, 10), Number(r.total)]));
  const dailySales = [];
  for (let i = 13; i >= 0; i--) {
    const dt = addDays(today, -i);
    dailySales.push({
      date: dt,
      label: new Date(`${dt}T00:00:00`).toLocaleDateString('en-US', { day: '2-digit', month: 'short' }),
      sales: dailySalesMap.get(dt) ?? 0,
    });
  }

  // Chart 4: Delivery status last 7 days
  const sevenDaysAgo = addDays(today, -6);
  const [deliveryStatusRaw] = await pool.query<DbRow[]>(
    `SELECT delivery_date,
            SUM(CASE WHEN status = 'DELIVERED' THEN 1 ELSE 0 END) AS delivered,
            SUM(CASE WHEN status = 'MISSED' THEN 1 ELSE 0 END) AS missed,
            SUM(CASE WHEN status = 'PENDING' THEN 1 ELSE 0 END) AS pending
     FROM deliveries
     WHERE delivery_date BETWEEN ? AND ?
     GROUP BY delivery_date
     ORDER BY delivery_date ASC`,
    [sevenDaysAgo, today],
  );
  const delivStatusMap = new Map(
    deliveryStatusRaw.map((r) => [String(r.delivery_date).slice(0, 10), r]),
  );
  const deliveryStatus7Days = [];
  for (let i = 6; i >= 0; i--) {
    const dt = addDays(today, -i);
    const row = delivStatusMap.get(dt);
    deliveryStatus7Days.push({
      date: dt,
      label: new Date(`${dt}T00:00:00`).toLocaleDateString('en-US', { weekday: 'short', day: 'numeric' }),
      delivered: Number(row?.delivered ?? 0),
      missed: Number(row?.missed ?? 0),
      pending: Number(row?.pending ?? 0),
    });
  }

  // Chart 5: Stock vs Reorder Level
  const [stockVsReorder] = await pool.query<DbRow[]>(
    `SELECT product_name, stock_qty, reorder_level
     FROM products
     WHERE is_active = TRUE
     ORDER BY (stock_qty - reorder_level) ASC
     LIMIT 12`,
  );

  // Chart 6: Top 10 outstanding customers
  const [topOutstanding] = await pool.query<DbRow[]>(
    `SELECT c.customer_id, c.full_name,
            ROUND(SUM(b.total_amount - b.paid_amount), 2) AS outstanding
     FROM bills b
     JOIN customers c ON c.customer_id = b.customer_id
     WHERE b.status IN ('UNPAID','PARTIAL')
     GROUP BY c.customer_id, c.full_name
     ORDER BY outstanding DESC
     LIMIT 10`,
  );

  // Chart 7: Expenses by category (last 90 days)
  const [expensesByCategory] = await pool.query<DbRow[]>(
    `SELECT category AS name, ROUND(SUM(amount), 2) AS value
     FROM expenses
     WHERE expense_date >= ?
     GROUP BY category
     ORDER BY value DESC`,
    [ninetyDaysAgo],
  );

  return {
    kpis: {
      today_sales: todaySales,
      month_sales: monthPnl.total_revenue,
      month_net_profit: monthPnl.net_profit,
      total_outstanding: Number(outstandingRows[0].total),
      low_stock_count: lowStockRows.length,
      pending_deliveries: Number(pendingDelivRows[0].cnt),
      active_subscriptions: Number(activeSubRows[0].cnt),
    },
    charts: {
      revenueVsProfit,
      salesByCategory,
      dailySales,
      deliveryStatus7Days,
      stockVsReorder,
      topOutstanding,
      expensesByCategory,
    },
    lowStockAlerts: lowStockRows,
  };
}
