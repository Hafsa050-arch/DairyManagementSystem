import { Router } from 'express';
import { authenticate, requireRoles } from '../middleware/auth';
import { sendCsv } from '../utils/csv';
import { pool, DbRow } from '../config/db';
import { asyncHandler } from './helpers';
import { getDashboardData } from '../services/dashboard.service';
import * as reportService from '../services/report.service';

const router = Router();
router.use(authenticate);

router.get(
  '/dashboard',
  requireRoles('ADMIN', 'MANAGER'),
  asyncHandler(async (_req, res) => {
    res.json(await getDashboardData());
  }),
);

router.get(
  '/audit-logs',
  requireRoles('ADMIN'),
  asyncHandler(async (_req, res) => {
    const [rows] = await pool.query<DbRow[]>(
      `SELECT a.audit_id, a.action, a.entity_type, a.entity_id, a.details, a.created_at,
              u.full_name AS user_name, u.username
       FROM audit_logs a
       LEFT JOIN users u ON u.user_id = a.user_id
       ORDER BY a.created_at DESC, a.audit_id DESC
       LIMIT 100`,
    );
    res.json({ data: rows });
  }),
);

// ---------- REPORTS (10 reports + ?format=csv) ----------
router.use('/reports', requireRoles('ADMIN', 'MANAGER'));

function qStr(val: unknown): string | undefined {
  return typeof val === 'string' && val.trim() ? val.trim() : undefined;
}

router.get(
  '/reports/today-sales',
  asyncHandler(async (req, res) => {
    const data = await reportService.reportTodaySales(qStr(req.query.date));
    if (req.query.format === 'csv') {
      sendCsv(res, 'today-sales.csv', data.rows as unknown as Record<string, unknown>[]);
      return;
    }
    res.json(data);
  }),
);

router.get(
  '/reports/product-sales',
  asyncHandler(async (req, res) => {
    const data = await reportService.reportProductSales(qStr(req.query.from), qStr(req.query.to));
    if (req.query.format === 'csv') {
      sendCsv(res, 'product-sales.csv', data.rows as unknown as Record<string, unknown>[]);
      return;
    }
    res.json(data);
  }),
);

router.get(
  '/reports/monthly-revenue',
  asyncHandler(async (req, res) => {
    const months = req.query.months ? Math.min(24, Math.max(1, Number(req.query.months))) : 6;
    const data = await reportService.reportMonthlyRevenue(months);
    if (req.query.format === 'csv') {
      sendCsv(res, 'monthly-revenue.csv', data.rows as unknown as Record<string, unknown>[]);
      return;
    }
    res.json(data);
  }),
);

router.get(
  '/reports/suppliers',
  asyncHandler(async (req, res) => {
    const data = await reportService.reportSuppliers();
    if (req.query.format === 'csv') {
      sendCsv(res, 'suppliers-report.csv', data.rows as unknown as Record<string, unknown>[]);
      return;
    }
    res.json(data);
  }),
);

router.get(
  '/reports/inventory',
  asyncHandler(async (req, res) => {
    const data = await reportService.reportInventory();
    if (req.query.format === 'csv') {
      sendCsv(res, 'inventory-report.csv', data.rows as unknown as Record<string, unknown>[]);
      return;
    }
    res.json(data);
  }),
);

router.get(
  '/reports/pending-payments',
  asyncHandler(async (req, res) => {
    const data = await reportService.reportPendingPayments();
    if (req.query.format === 'csv') {
      sendCsv(res, 'pending-payments.csv', data.rows as unknown as Record<string, unknown>[]);
      return;
    }
    res.json(data);
  }),
);

router.get(
  '/reports/customer-purchases',
  asyncHandler(async (req, res) => {
    const data = await reportService.reportCustomerPurchases(
      qStr(req.query.from),
      qStr(req.query.to),
    );
    if (req.query.format === 'csv') {
      sendCsv(res, 'customer-purchases.csv', data.rows as unknown as Record<string, unknown>[]);
      return;
    }
    res.json(data);
  }),
);

router.get(
  '/reports/customer-performance',
  asyncHandler(async (req, res) => {
    const data = await reportService.reportCustomerPerformance(qStr(req.query.month));
    if (req.query.format === 'csv') {
      sendCsv(res, 'customer-performance.csv', data.rows as unknown as Record<string, unknown>[]);
      return;
    }
    res.json(data);
  }),
);

router.get(
  '/reports/delivery-tracking',
  asyncHandler(async (req, res) => {
    const data = await reportService.reportDeliveryTracking(
      qStr(req.query.from),
      qStr(req.query.to),
    );
    if (req.query.format === 'csv') {
      sendCsv(res, 'delivery-tracking.csv', data.rows as unknown as Record<string, unknown>[]);
      return;
    }
    res.json(data);
  }),
);

router.get(
  '/reports/profit-loss',
  asyncHandler(async (req, res) => {
    const data = await reportService.reportProfitLoss(qStr(req.query.from), qStr(req.query.to));
    if (req.query.format === 'csv') {
      sendCsv(res, 'profit-loss.csv', data.rows as unknown as Record<string, unknown>[]);
      return;
    }
    res.json(data);
  }),
);

export default router;
