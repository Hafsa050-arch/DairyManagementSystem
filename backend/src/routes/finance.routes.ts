import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRoles } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { parsePagination } from '../utils/pagination';
import { sendCsv } from '../utils/csv';
import { asyncHandler, parseId } from './helpers';
import * as saleService from '../services/sale.service';
import * as billService from '../services/bill.service';
import * as paymentService from '../services/payment.service';
import * as expenseService from '../services/expense.service';

const router = Router();
router.use(authenticate);

// ---------- SALES (WALKIN & ADDITIONAL) ----------
const createSaleSchema = z.object({
  sale_type: z.enum(['WALKIN', 'ADDITIONAL']),
  customer_id: z.coerce.number().int().positive().optional().nullable(),
  sale_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  discount: z.coerce.number().min(0).default(0),
  payment_method: z.enum(['CASH', 'CARD', 'MOBILE', 'BANK']).optional().nullable(),
  items: z
    .array(
      z.object({
        product_id: z.coerce.number().int().positive(),
        quantity: z.coerce.number().positive('Quantity must be > 0'),
      }),
    )
    .min(1, 'Cart cannot be empty'),
});

router.get(
  '/sales',
  requireRoles('ADMIN', 'MANAGER', 'CASHIER'),
  asyncHandler(async (req, res) => {
    const params = parsePagination(
      req.query as Record<string, unknown>,
      {
        sale_date: 'sa.sale_date',
        sale_id: 'sa.sale_id',
        net_total: 'net_total',
      },
      'sale_id',
      'DESC',
    );
    const saleType =
      req.query.sale_type === 'WALKIN' || req.query.sale_type === 'ADDITIONAL'
        ? req.query.sale_type
        : undefined;
    res.json(
      await saleService.listSales(params, {
        saleType,
        customerId: req.query.customer_id ? Number(req.query.customer_id) : undefined,
        from: typeof req.query.from === 'string' && req.query.from ? req.query.from : undefined,
        to: typeof req.query.to === 'string' && req.query.to ? req.query.to : undefined,
      }),
    );
  }),
);

router.get(
  '/sales/:id',
  requireRoles('ADMIN', 'MANAGER', 'CASHIER'),
  asyncHandler(async (req, res) => {
    res.json(await saleService.getSaleById(parseId(req.params.id, 'sale ID')));
  }),
);

router.post(
  '/sales',
  requireRoles('ADMIN', 'MANAGER', 'CASHIER'),
  validateBody(createSaleSchema),
  asyncHandler(async (req, res) => {
    res.status(201).json(await saleService.createSale(req.body, req.user!.user_id));
  }),
);

// ---------- BILLS ----------
const generateBillsSchema = z.object({
  month: z.string().regex(/^\d{4}-\d{2}(-\d{2})?$/, 'Expected month YYYY-MM'),
});

router.post(
  '/bills/generate',
  requireRoles('ADMIN', 'MANAGER'),
  validateBody(generateBillsSchema),
  asyncHandler(async (req, res) => {
    res.json(await billService.generateMonthlyBills(req.body.month, req.user!.user_id));
  }),
);

router.get(
  '/bills/outstanding',
  requireRoles('ADMIN', 'MANAGER', 'CASHIER'),
  asyncHandler(async (req, res) => {
    const result = await billService.getOutstandingBalances();
    if (req.query.format === 'csv') {
      sendCsv(
        res,
        'outstanding-balances.csv',
        result.bills as unknown as Record<string, unknown>[],
      );
      return;
    }
    res.json(result);
  }),
);

router.get(
  '/bills',
  requireRoles('ADMIN', 'MANAGER', 'CASHIER'),
  asyncHandler(async (req, res) => {
    const params = parsePagination(
      req.query as Record<string, unknown>,
      {
        bill_month: 'b.bill_month',
        total_amount: 'b.total_amount',
        balance: 'balance',
        customer_name: 'c.full_name',
        status: 'b.status',
      },
      'bill_month',
      'DESC',
    );
    res.json(
      await billService.listBills(params, {
        status: typeof req.query.status === 'string' && req.query.status ? req.query.status : undefined,
        month: typeof req.query.month === 'string' && req.query.month ? req.query.month : undefined,
        customerId: req.query.customer_id ? Number(req.query.customer_id) : undefined,
      }),
    );
  }),
);

router.get(
  '/bills/:id',
  requireRoles('ADMIN', 'MANAGER', 'CASHIER'),
  asyncHandler(async (req, res) => {
    res.json(await billService.getBillById(parseId(req.params.id, 'bill ID')));
  }),
);

router.delete(
  '/bills/:id',
  requireRoles('ADMIN', 'MANAGER'),
  asyncHandler(async (req, res) => {
    await billService.deleteBill(parseId(req.params.id, 'bill ID'), req.user!.user_id);
    res.status(204).send();
  }),
);

// ---------- PAYMENTS ----------
const paymentSchema = z.object({
  bill_id: z.coerce.number().int().positive(),
  amount: z.coerce.number().positive('Payment amount must be greater than zero'),
  method: z.enum(['CASH', 'CARD', 'MOBILE', 'BANK']),
  payment_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
});

router.get(
  '/payments',
  requireRoles('ADMIN', 'MANAGER', 'CASHIER'),
  asyncHandler(async (req, res) => {
    const params = parsePagination(
      req.query as Record<string, unknown>,
      {
        payment_date: 'py.payment_date',
        amount: 'py.amount',
        payment_id: 'py.payment_id',
      },
      'payment_date',
      'DESC',
    );
    res.json(
      await paymentService.listPayments(params, {
        billId: req.query.bill_id ? Number(req.query.bill_id) : undefined,
        customerId: req.query.customer_id ? Number(req.query.customer_id) : undefined,
        method: typeof req.query.method === 'string' && req.query.method ? req.query.method : undefined,
        from: typeof req.query.from === 'string' && req.query.from ? req.query.from : undefined,
        to: typeof req.query.to === 'string' && req.query.to ? req.query.to : undefined,
      }),
    );
  }),
);

router.post(
  '/payments',
  requireRoles('ADMIN', 'MANAGER', 'CASHIER'),
  validateBody(paymentSchema),
  asyncHandler(async (req, res) => {
    res.status(201).json(await paymentService.recordPayment(req.body, req.user!.user_id));
  }),
);

// ---------- EXPENSES ----------
const expenseSchema = z.object({
  expense_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid date (YYYY-MM-DD)'),
  category: z.string().min(2).max(80),
  amount: z.coerce.number().positive('Amount must be greater than zero'),
  description: z.string().max(255).optional().nullable(),
});

router.get(
  '/expenses',
  requireRoles('ADMIN', 'MANAGER'),
  asyncHandler(async (req, res) => {
    const params = parsePagination(
      req.query as Record<string, unknown>,
      {
        expense_date: 'e.expense_date',
        amount: 'e.amount',
        category: 'e.category',
      },
      'expense_date',
      'DESC',
    );
    res.json(
      await expenseService.listExpenses(params, {
        category:
          typeof req.query.category === 'string' && req.query.category
            ? req.query.category
            : undefined,
        from: typeof req.query.from === 'string' && req.query.from ? req.query.from : undefined,
        to: typeof req.query.to === 'string' && req.query.to ? req.query.to : undefined,
      }),
    );
  }),
);

router.post(
  '/expenses',
  requireRoles('ADMIN', 'MANAGER'),
  validateBody(expenseSchema),
  asyncHandler(async (req, res) => {
    res.status(201).json(await expenseService.createExpense(req.body, req.user!.user_id));
  }),
);

router.patch(
  '/expenses/:id',
  requireRoles('ADMIN', 'MANAGER'),
  validateBody(expenseSchema.partial()),
  asyncHandler(async (req, res) => {
    res.json(await expenseService.updateExpense(parseId(req.params.id), req.body));
  }),
);

router.delete(
  '/expenses/:id',
  requireRoles('ADMIN', 'MANAGER'),
  asyncHandler(async (req, res) => {
    await expenseService.deleteExpense(parseId(req.params.id));
    res.status(204).send();
  }),
);

export default router;
