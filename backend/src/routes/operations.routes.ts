import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRoles } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { parsePagination } from '../utils/pagination';
import { asyncHandler, parseId } from './helpers';
import * as customerService from '../services/customer.service';
import * as planService from '../services/plan.service';
import * as subscriptionService from '../services/subscription.service';
import * as deliveryService from '../services/delivery.service';

const router = Router();
router.use(authenticate);

// ---------- CUSTOMERS ----------
const customerCreateSchema = z.object({
  full_name: z.string().min(2).max(120),
  phone: z.string().min(5).max(30),
  address: z.string().min(3).max(255),
  customer_type: z.enum(['MONTHLY', 'REGULAR']).default('MONTHLY'),
  status: z.enum(['ACTIVE', 'SUSPENDED', 'CLOSED']).default('ACTIVE'),
});

router.get(
  '/customers',
  requireRoles('ADMIN', 'MANAGER', 'CASHIER'),
  asyncHandler(async (req, res) => {
    const params = parsePagination(
      req.query as Record<string, unknown>,
      {
        full_name: 'c.full_name',
        status: 'c.status',
        customer_type: 'c.customer_type',
        outstanding_balance: 'outstanding_balance',
        created_at: 'c.created_at',
      },
      'full_name',
      'ASC',
    );
    res.json(
      await customerService.listCustomers(params, {
        status: typeof req.query.status === 'string' && req.query.status ? req.query.status : undefined,
        customerType:
          typeof req.query.customer_type === 'string' && req.query.customer_type
            ? req.query.customer_type
            : undefined,
      }),
    );
  }),
);

router.post(
  '/customers',
  requireRoles('ADMIN', 'MANAGER', 'CASHIER'),
  validateBody(customerCreateSchema),
  asyncHandler(async (req, res) => {
    res.status(201).json(await customerService.createCustomer(req.body));
  }),
);

router.get(
  '/customers/:id/summary',
  requireRoles('ADMIN', 'MANAGER', 'CASHIER'),
  asyncHandler(async (req, res) => {
    res.json(await customerService.getCustomerSummary(parseId(req.params.id, 'customer ID')));
  }),
);

router.patch(
  '/customers/:id',
  requireRoles('ADMIN', 'MANAGER'),
  validateBody(customerCreateSchema.partial()),
  asyncHandler(async (req, res) => {
    res.json(await customerService.updateCustomer(parseId(req.params.id, 'customer ID'), req.body));
  }),
);

// ---------- PLANS ----------
const planItemSchema = z.object({
  product_id: z.coerce.number().int().positive(),
  daily_qty: z.coerce.number().positive('Daily quantity must be > 0'),
});

const planCreateSchema = z.object({
  plan_name: z.string().min(2).max(100),
  delivery_charge: z.coerce.number().min(0).default(0),
  items: z.array(planItemSchema).min(1, 'At least one item is required in a plan'),
});

router.get(
  '/plans',
  requireRoles('ADMIN', 'MANAGER', 'CASHIER'),
  asyncHandler(async (_req, res) => {
    res.json({ data: await planService.listPlans() });
  }),
);

router.get(
  '/plans/:id',
  requireRoles('ADMIN', 'MANAGER'),
  asyncHandler(async (req, res) => {
    res.json(await planService.getPlanById(parseId(req.params.id, 'plan ID')));
  }),
);

router.post(
  '/plans',
  requireRoles('ADMIN', 'MANAGER'),
  validateBody(planCreateSchema),
  asyncHandler(async (req, res) => {
    res.status(201).json(await planService.createPlan(req.body));
  }),
);

router.patch(
  '/plans/:id',
  requireRoles('ADMIN', 'MANAGER'),
  validateBody(planCreateSchema.partial()),
  asyncHandler(async (req, res) => {
    res.json(await planService.updatePlan(parseId(req.params.id, 'plan ID'), req.body));
  }),
);

// ---------- SUBSCRIPTIONS ----------
const subscriptionCreateSchema = z.object({
  customer_id: z.coerce.number().int().positive(),
  plan_id: z.coerce.number().int().positive(),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid date (YYYY-MM-DD)'),
  end_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .nullable(),
});

router.get(
  '/subscriptions',
  requireRoles('ADMIN', 'MANAGER'),
  asyncHandler(async (req, res) => {
    const params = parsePagination(
      req.query as Record<string, unknown>,
      {
        start_date: 's.start_date',
        status: 's.status',
        customer_name: 'c.full_name',
        plan_name: 'pl.plan_name',
      },
      'start_date',
      'DESC',
    );
    res.json(
      await subscriptionService.listSubscriptions(params, {
        status: typeof req.query.status === 'string' && req.query.status ? req.query.status : undefined,
        customerId: req.query.customer_id ? Number(req.query.customer_id) : undefined,
      }),
    );
  }),
);

router.post(
  '/subscriptions',
  requireRoles('ADMIN', 'MANAGER'),
  validateBody(subscriptionCreateSchema),
  asyncHandler(async (req, res) => {
    res.status(201).json(await subscriptionService.createSubscription(req.body));
  }),
);

router.post(
  '/subscriptions/:id/pause',
  requireRoles('ADMIN', 'MANAGER'),
  asyncHandler(async (req, res) => {
    res.json(
      await subscriptionService.updateSubscriptionStatus(
        parseId(req.params.id, 'subscription ID'),
        'PAUSED',
      ),
    );
  }),
);

router.post(
  '/subscriptions/:id/resume',
  requireRoles('ADMIN', 'MANAGER'),
  asyncHandler(async (req, res) => {
    res.json(
      await subscriptionService.updateSubscriptionStatus(
        parseId(req.params.id, 'subscription ID'),
        'ACTIVE',
      ),
    );
  }),
);

router.post(
  '/subscriptions/:id/cancel',
  requireRoles('ADMIN', 'MANAGER'),
  asyncHandler(async (req, res) => {
    res.json(
      await subscriptionService.updateSubscriptionStatus(
        parseId(req.params.id, 'subscription ID'),
        'CANCELLED',
      ),
    );
  }),
);

// ---------- DELIVERIES ----------
const generateDeliveriesSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid date (YYYY-MM-DD)'),
});

const updateDeliverySchema = z.object({
  status: z.enum(['DELIVERED', 'MISSED']).optional(),
  remarks: z.string().max(255).optional().nullable(),
  delivery_user_id: z.coerce.number().int().positive().optional().nullable(),
});

router.post(
  '/deliveries/generate',
  requireRoles('ADMIN', 'MANAGER'),
  validateBody(generateDeliveriesSchema),
  asyncHandler(async (req, res) => {
    res.json(await deliveryService.generateDeliveriesForDate(req.body.date));
  }),
);

router.get(
  '/deliveries/mine',
  requireRoles('DELIVERY', 'ADMIN', 'MANAGER'),
  asyncHandler(async (req, res) => {
    const date = typeof req.query.date === 'string' && req.query.date ? req.query.date : undefined;
    res.json({ data: await deliveryService.getMyDeliveries(req.user!.user_id, date) });
  }),
);

router.get(
  '/deliveries/performance',
  requireRoles('ADMIN', 'MANAGER'),
  asyncHandler(async (req, res) => {
    const month = typeof req.query.month === 'string' && req.query.month ? req.query.month : undefined;
    res.json(await deliveryService.getDeliveryPerformance(month));
  }),
);

router.get(
  '/deliveries',
  requireRoles('ADMIN', 'MANAGER'),
  asyncHandler(async (req, res) => {
    res.json({
      data: await deliveryService.listDeliveries({
        date: typeof req.query.date === 'string' && req.query.date ? req.query.date : undefined,
        from: typeof req.query.from === 'string' && req.query.from ? req.query.from : undefined,
        to: typeof req.query.to === 'string' && req.query.to ? req.query.to : undefined,
        status: typeof req.query.status === 'string' && req.query.status ? req.query.status : undefined,
        riderId: req.query.rider ? Number(req.query.rider) : undefined,
        search: typeof req.query.search === 'string' && req.query.search ? req.query.search : undefined,
      }),
    });
  }),
);

router.patch(
  '/deliveries/:id',
  requireRoles('ADMIN', 'MANAGER', 'DELIVERY'),
  validateBody(updateDeliverySchema),
  asyncHandler(async (req, res) => {
    res.json(
      await deliveryService.updateDelivery(
        parseId(req.params.id, 'delivery ID'),
        req.body,
        req.user!,
      ),
    );
  }),
);

export default router;
