import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRoles } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { parsePagination } from '../utils/pagination';
import { asyncHandler, parseId } from './helpers';
import * as userService from '../services/user.service';
import * as catalogService from '../services/catalog.service';
import * as purchaseService from '../services/purchase.service';
import * as inventoryService from '../services/inventory.service';

const router = Router();
router.use(authenticate);

// ---------- USERS (ADMIN ONLY) ----------
const createUserSchema = z.object({
  username: z.string().min(3).max(50).regex(/^[a-zA-Z0-9._-]+$/, 'Username can only contain letters, numbers, dot, underscore, hyphen'),
  full_name: z.string().min(2).max(120),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  role: z.enum(['ADMIN', 'MANAGER', 'CASHIER', 'DELIVERY']),
});

const updateUserSchema = z.object({
  full_name: z.string().min(2).max(120).optional(),
  role: z.enum(['ADMIN', 'MANAGER', 'CASHIER', 'DELIVERY']).optional(),
  is_active: z.boolean().optional(),
  password: z.string().min(6, 'Password must be at least 6 characters').optional(),
});

router.get(
  '/users',
  requireRoles('ADMIN'),
  asyncHandler(async (req, res) => {
    const params = parsePagination(
      req.query as Record<string, unknown>,
      { username: 'username', full_name: 'full_name', role: 'role', created_at: 'created_at' },
      'created_at',
      'DESC',
    );
    const roleFilter = typeof req.query.role === 'string' && req.query.role ? req.query.role : undefined;
    res.json(await userService.listUsers(params, roleFilter));
  }),
);

router.get(
  '/riders',
  requireRoles('ADMIN', 'MANAGER'),
  asyncHandler(async (_req, res) => {
    res.json({ data: await userService.listRiders() });
  }),
);

router.post(
  '/users',
  requireRoles('ADMIN'),
  validateBody(createUserSchema),
  asyncHandler(async (req, res) => {
    res.status(201).json(await userService.createUser(req.body, req.user!.user_id));
  }),
);

router.patch(
  '/users/:id',
  requireRoles('ADMIN'),
  validateBody(updateUserSchema),
  asyncHandler(async (req, res) => {
    res.json(await userService.updateUser(parseId(req.params.id, 'user ID'), req.body, req.user!.user_id));
  }),
);

// ---------- CATEGORIES ----------
const categorySchema = z.object({
  category_name: z.string().min(2, 'Category name is required').max(80),
});

router.get(
  '/categories',
  requireRoles('ADMIN', 'MANAGER', 'CASHIER'),
  asyncHandler(async (_req, res) => {
    res.json({ data: await catalogService.listCategories() });
  }),
);

router.post(
  '/categories',
  requireRoles('ADMIN', 'MANAGER'),
  validateBody(categorySchema),
  asyncHandler(async (req, res) => {
    res.status(201).json(await catalogService.createCategory(req.body.category_name));
  }),
);

router.patch(
  '/categories/:id',
  requireRoles('ADMIN', 'MANAGER'),
  validateBody(categorySchema),
  asyncHandler(async (req, res) => {
    res.json(await catalogService.updateCategory(parseId(req.params.id), req.body.category_name));
  }),
);

router.delete(
  '/categories/:id',
  requireRoles('ADMIN', 'MANAGER'),
  asyncHandler(async (req, res) => {
    await catalogService.deleteCategory(parseId(req.params.id));
    res.status(204).send();
  }),
);

// ---------- PRODUCTS ----------
const productCreateSchema = z.object({
  category_id: z.coerce.number().int().positive(),
  product_name: z.string().min(2).max(120),
  unit: z.enum(['LITRE', 'KG', 'PIECE', 'PACK']),
  selling_price: z.coerce.number().positive('Selling price must be greater than 0'),
  cost_price: z.coerce.number().positive('Cost price must be greater than 0'),
  reorder_level: z.coerce.number().min(0).default(10),
});

const productUpdateSchema = productCreateSchema.partial().extend({
  is_active: z.boolean().optional(),
});

router.get(
  '/products',
  requireRoles('ADMIN', 'MANAGER', 'CASHIER'),
  asyncHandler(async (req, res) => {
    const params = parsePagination(
      req.query as Record<string, unknown>,
      {
        product_name: 'p.product_name',
        selling_price: 'p.selling_price',
        stock_qty: 'p.stock_qty',
        category_name: 'c.category_name',
        created_at: 'p.created_at',
      },
      'product_name',
      'ASC',
    );
    const categoryId = req.query.category_id ? Number(req.query.category_id) : undefined;
    const activeOnly = req.query.active_only === 'true';
    res.json(await catalogService.listProducts(params, { categoryId, activeOnly }));
  }),
);

router.get(
  '/products/price-history',
  requireRoles('ADMIN', 'MANAGER'),
  asyncHandler(async (_req, res) => {
    res.json({ data: await catalogService.getProductPriceHistory() });
  }),
);

router.get(
  '/products/:id',
  requireRoles('ADMIN', 'MANAGER', 'CASHIER'),
  asyncHandler(async (req, res) => {
    res.json(await catalogService.getProductById(parseId(req.params.id, 'product ID')));
  }),
);

router.get(
  '/products/:id/price-history',
  requireRoles('ADMIN', 'MANAGER'),
  asyncHandler(async (req, res) => {
    res.json({
      data: await catalogService.getProductPriceHistory(parseId(req.params.id, 'product ID')),
    });
  }),
);

router.post(
  '/products',
  requireRoles('ADMIN', 'MANAGER'),
  validateBody(productCreateSchema),
  asyncHandler(async (req, res) => {
    res.status(201).json(await catalogService.createProduct(req.body, req.user!.user_id));
  }),
);

router.patch(
  '/products/:id',
  requireRoles('ADMIN', 'MANAGER'),
  validateBody(productUpdateSchema),
  asyncHandler(async (req, res) => {
    res.json(
      await catalogService.updateProduct(
        parseId(req.params.id, 'product ID'),
        req.body,
        req.user!.user_id,
      ),
    );
  }),
);

// ---------- SUPPLIERS ----------
const supplierSchema = z.object({
  supplier_name: z.string().min(2).max(120),
  phone: z.string().min(5).max(30),
  city: z.string().max(80).optional().nullable(),
});

router.get(
  '/suppliers',
  requireRoles('ADMIN', 'MANAGER'),
  asyncHandler(async (req, res) => {
    const params = parsePagination(
      req.query as Record<string, unknown>,
      {
        supplier_name: 's.supplier_name',
        city: 's.city',
        total_purchased: 'total_purchased',
        payable_balance: 'payable_balance',
      },
      'supplier_name',
      'ASC',
    );
    res.json(await catalogService.listSuppliers(params));
  }),
);

router.post(
  '/suppliers',
  requireRoles('ADMIN', 'MANAGER'),
  validateBody(supplierSchema),
  asyncHandler(async (req, res) => {
    res.status(201).json(await catalogService.createSupplier(req.body));
  }),
);

router.patch(
  '/suppliers/:id',
  requireRoles('ADMIN', 'MANAGER'),
  validateBody(supplierSchema.partial()),
  asyncHandler(async (req, res) => {
    res.json(await catalogService.updateSupplier(parseId(req.params.id), req.body));
  }),
);

router.delete(
  '/suppliers/:id',
  requireRoles('ADMIN', 'MANAGER'),
  asyncHandler(async (req, res) => {
    await catalogService.deleteSupplier(parseId(req.params.id));
    res.status(204).send();
  }),
);

// ---------- PURCHASES ----------
const purchaseSchema = z.object({
  supplier_id: z.coerce.number().int().positive(),
  purchase_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid date (YYYY-MM-DD)'),
  paid_amount: z.coerce.number().min(0).default(0),
  invoice_no: z.string().max(80).optional().nullable(),
  notes: z.string().max(255).optional().nullable(),
  items: z
    .array(
      z.object({
        product_id: z.coerce.number().int().positive(),
        quantity: z.coerce.number().positive('Quantity must be > 0'),
        unit_cost: z.coerce.number().positive('Unit cost must be > 0'),
      }),
    )
    .min(1, 'At least one purchase item is required'),
});

router.get(
  '/purchases',
  requireRoles('ADMIN', 'MANAGER'),
  asyncHandler(async (req, res) => {
    const params = parsePagination(
      req.query as Record<string, unknown>,
      {
        purchase_date: 'pu.purchase_date',
        purchase_id: 'pu.purchase_id',
        total_amount: 'total_amount',
        supplier_name: 's.supplier_name',
      },
      'purchase_date',
      'DESC',
    );
    res.json(
      await purchaseService.listPurchases(params, {
        supplierId: req.query.supplier_id ? Number(req.query.supplier_id) : undefined,
        from: typeof req.query.from === 'string' && req.query.from ? req.query.from : undefined,
        to: typeof req.query.to === 'string' && req.query.to ? req.query.to : undefined,
      }),
    );
  }),
);

router.get(
  '/purchases/:id',
  requireRoles('ADMIN', 'MANAGER'),
  asyncHandler(async (req, res) => {
    res.json(await purchaseService.getPurchaseById(parseId(req.params.id, 'purchase ID')));
  }),
);

router.post(
  '/purchases',
  requireRoles('ADMIN', 'MANAGER'),
  validateBody(purchaseSchema),
  asyncHandler(async (req, res) => {
    res.status(201).json(await purchaseService.createPurchase(req.body, req.user!.user_id));
  }),
);

// ---------- INVENTORY ----------
const adjustStockSchema = z.object({
  product_id: z.coerce.number().int().positive(),
  qty_change: z.coerce.number().refine((v) => v !== 0, 'Quantity change cannot be zero'),
  reason: z.string().min(3, 'A clear reason is required (min 3 characters)').max(255),
});

router.get(
  '/inventory',
  requireRoles('ADMIN', 'MANAGER', 'CASHIER'),
  asyncHandler(async (req, res) => {
    const params = parsePagination(
      req.query as Record<string, unknown>,
      {
        product_name: 'p.product_name',
        stock_qty: 'p.stock_qty',
        reorder_level: 'p.reorder_level',
        stock_value: 'stock_value',
      },
      'stock_qty',
      'ASC',
    );
    const status =
      req.query.status === 'OK' || req.query.status === 'LOW' || req.query.status === 'OUT'
        ? req.query.status
        : undefined;
    const categoryId = req.query.category_id ? Number(req.query.category_id) : undefined;
    res.json(await inventoryService.listInventory(params, { status, categoryId }));
  }),
);

router.get(
  '/inventory/low-stock',
  requireRoles('ADMIN', 'MANAGER', 'CASHIER'),
  asyncHandler(async (_req, res) => {
    res.json({ data: await inventoryService.getLowStockAlerts() });
  }),
);

router.get(
  '/inventory/movements',
  requireRoles('ADMIN', 'MANAGER'),
  asyncHandler(async (req, res) => {
    const params = parsePagination(
      req.query as Record<string, unknown>,
      { created_at: 'm.created_at' },
      'created_at',
      'DESC',
    );
    const productId = req.query.product_id ? Number(req.query.product_id) : undefined;
    const movementType =
      typeof req.query.movement_type === 'string' && req.query.movement_type
        ? req.query.movement_type
        : undefined;
    res.json(await inventoryService.listMovements(params, { productId, movementType }));
  }),
);

router.post(
  '/inventory/adjust',
  requireRoles('ADMIN', 'MANAGER'),
  validateBody(adjustStockSchema),
  asyncHandler(async (req, res) => {
    res.json(await inventoryService.adjustStock(req.body, req.user!.user_id));
  }),
);

export default router;
