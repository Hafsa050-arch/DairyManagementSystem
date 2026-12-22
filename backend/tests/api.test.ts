import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { closePool, pool, DbRow } from '../src/config/db';
import { env } from '../src/config/env';

const app = createApp();
const password = env.SEED_DEFAULT_PASSWORD;

let adminToken = '';
let managerToken = '';
let cashierToken = '';
let rider1Token = '';

async function loginAs(username: string): Promise<string> {
  const res = await request(app)
    .post('/api/auth/login')
    .send({ username, password });
  expect(res.status).toBe(200);
  expect(res.body.token).toBeTruthy();
  return res.body.token;
}

describe('DSMS API — Business Rules & RBAC Test Suite', () => {
  const testTag = `t${Date.now()}`;
  let testProductId = 0;
  let testSupplierId = 0;
  let testCustomerId = 0;
  let testPlanId = 0;
  let testSubId = 0;
  let testBillId = 0;

  beforeAll(async () => {
    adminToken = await loginAs('admin1');
    managerToken = await loginAs('manager1');
    cashierToken = await loginAs('cashier1');
    rider1Token = await loginAs('rider1');
  });

  afterAll(async () => {
    await closePool();
  });

  it('1. Auth & RBAC: rejects unauthenticated requests and enforces role boundaries', async () => {
    const noAuth = await request(app).get('/api/products');
    expect(noAuth.status).toBe(401);

    const cashierUsers = await request(app)
      .get('/api/users')
      .set('Authorization', `Bearer ${cashierToken}`);
    expect(cashierUsers.status).toBe(403);

    const riderSales = await request(app)
      .get('/api/sales')
      .set('Authorization', `Bearer ${rider1Token}`);
    expect(riderSales.status).toBe(403);

    const adminUsers = await request(app)
      .get('/api/users')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminUsers.status).toBe(200);
    expect(adminUsers.body.data.length).toBeGreaterThanOrEqual(5);
  });

  it('2. Catalog & Price History: creating a product and changing selling_price logs price_history', async () => {
    const cats = await request(app)
      .get('/api/categories')
      .set('Authorization', `Bearer ${managerToken}`);
    expect(cats.status).toBe(200);
    const milkCatId = cats.body.data[0].category_id;

    const createRes = await request(app)
      .post('/api/products')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        category_id: milkCatId,
        product_name: `Test Milk ${testTag}`,
        unit: 'LITRE',
        selling_price: 200,
        cost_price: 150,
        reorder_level: 5,
      });
    expect(createRes.status).toBe(201);
    testProductId = createRes.body.product_id;

    const updateRes = await request(app)
      .patch(`/api/products/${testProductId}`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ selling_price: 225 });
    expect(updateRes.status).toBe(200);
    expect(Number(updateRes.body.selling_price)).toBe(225);

    const histRes = await request(app)
      .get(`/api/products/${testProductId}/price-history`)
      .set('Authorization', `Bearer ${managerToken}`);
    expect(histRes.status).toBe(200);
    expect(histRes.body.data.length).toBe(1);
    expect(Number(histRes.body.data[0].old_price)).toBe(200);
    expect(Number(histRes.body.data[0].new_price)).toBe(225);
  });

  it('3. Purchases: purchase increases stock and updates product cost_price', async () => {
    const supRes = await request(app)
      .post('/api/suppliers')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ supplier_name: `Test Supplier ${testTag}`, phone: `0300${testTag.slice(-7)}`, city: 'Lahore' });
    expect(supRes.status).toBe(201);
    testSupplierId = supRes.body.supplier_id;

    const purRes = await request(app)
      .post('/api/purchases')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        supplier_id: testSupplierId,
        purchase_date: '2026-12-20',
        paid_amount: 1000,
        invoice_no: `INV-${testTag}`,
        items: [{ product_id: testProductId, quantity: 20, unit_cost: 162 }],
      });
    expect(purRes.status).toBe(201);

    const prodRes = await request(app)
      .get(`/api/products/${testProductId}`)
      .set('Authorization', `Bearer ${managerToken}`);
    expect(Number(prodRes.body.stock_qty)).toBe(20);
    expect(Number(prodRes.body.cost_price)).toBe(162);
  });

  it('4. Sales: decreases stock, rejects oversell, and rejects excessive discount', async () => {
    const oversell = await request(app)
      .post('/api/sales')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({
        sale_type: 'WALKIN',
        discount: 0,
        payment_method: 'CASH',
        items: [{ product_id: testProductId, quantity: 999 }],
      });
    expect(oversell.status).toBe(400);
    expect(oversell.body.error.code).toBe('INSUFFICIENT_STOCK');

    const badDiscount = await request(app)
      .post('/api/sales')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({
        sale_type: 'WALKIN',
        discount: 5000,
        payment_method: 'CASH',
        items: [{ product_id: testProductId, quantity: 2 }],
      });
    expect(badDiscount.status).toBe(400);

    const okSale = await request(app)
      .post('/api/sales')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({
        sale_type: 'WALKIN',
        discount: 25,
        payment_method: 'CASH',
        items: [{ product_id: testProductId, quantity: 4 }],
      });
    expect(okSale.status).toBe(201);
    expect(Number(okSale.body.net_total)).toBe(4 * 225 - 25);

    const prodRes = await request(app)
      .get(`/api/products/${testProductId}`)
      .set('Authorization', `Bearer ${managerToken}`);
    expect(Number(prodRes.body.stock_qty)).toBe(16);
  });

  it('5. Subscriptions: enforces unique ACTIVE subscription per customer', async () => {
    const custRes = await request(app)
      .post('/api/customers')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        full_name: `Test Customer ${testTag}`,
        phone: `0311${testTag.slice(-7)}`,
        address: 'Street 1, Lahore',
        customer_type: 'MONTHLY',
      });
    expect(custRes.status).toBe(201);
    testCustomerId = custRes.body.customer_id;

    const planRes = await request(app)
      .post('/api/plans')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        plan_name: `Test Plan ${testTag}`,
        delivery_charge: 150,
        items: [{ product_id: testProductId, daily_qty: 2 }],
      });
    expect(planRes.status).toBe(201);
    testPlanId = planRes.body.plan_id;

    const sub1 = await request(app)
      .post('/api/subscriptions')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        customer_id: testCustomerId,
        plan_id: testPlanId,
        start_date: '2026-01-01',
      });
    expect(sub1.status).toBe(201);
    testSubId = sub1.body.subscription_id;

    const sub2 = await request(app)
      .post('/api/subscriptions')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        customer_id: testCustomerId,
        plan_id: testPlanId,
        start_date: '2026-01-02',
      });
    expect(sub2.status).toBe(409);
  });

  it('6. Deliveries: generates without duplicates and DELIVERED reduces stock once', async () => {
    const testDate = '2026-01-15';
    const gen1 = await request(app)
      .post('/api/deliveries/generate')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ date: testDate });
    expect(gen1.status).toBe(200);
    expect(gen1.body.created).toBeGreaterThanOrEqual(1);

    const gen2 = await request(app)
      .post('/api/deliveries/generate')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ date: testDate });
    expect(gen2.status).toBe(200);
    expect(gen2.body.created).toBe(0);

    const [delivRows] = await pool.query<DbRow[]>(
      `SELECT delivery_id FROM deliveries WHERE subscription_id = ? AND delivery_date = ?`,
      [testSubId, testDate],
    );
    const deliveryId = Number(delivRows[0].delivery_id);

    const markDeliv = await request(app)
      .patch(`/api/deliveries/${deliveryId}`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ status: 'DELIVERED' });
    expect(markDeliv.status).toBe(200);

    // Stock decreased by 2 (16 -> 14)
    const prodRes = await request(app)
      .get(`/api/products/${testProductId}`)
      .set('Authorization', `Bearer ${managerToken}`);
    expect(Number(prodRes.body.stock_qty)).toBe(14);

    // Cannot change completed delivery
    const markAgain = await request(app)
      .patch(`/api/deliveries/${deliveryId}`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ status: 'MISSED' });
    expect(markAgain.status).toBe(400);
  });

  it('7. Bills & Payments: correct total, idempotent generation, partial payment, overpayment rejected, bill with payment cannot be deleted', async () => {
    // Also add 1 additional purchase in Jan 2026 (2 * 225 - 50 = 400)
    const addSale = await request(app)
      .post('/api/sales')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({
        sale_type: 'ADDITIONAL',
        customer_id: testCustomerId,
        sale_date: '2026-01-16',
        discount: 50,
        items: [{ product_id: testProductId, quantity: 2 }],
      });
    expect(addSale.status).toBe(201);

    // Expected bill for Jan 2026: 2*225 (delivery) + 400 (additional net) + 150 (fee) = 1000
    const gen1 = await request(app)
      .post('/api/bills/generate')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ month: '2026-01' });
    expect(gen1.status).toBe(200);
    expect(gen1.body.created).toBeGreaterThanOrEqual(1);

    const gen2 = await request(app)
      .post('/api/bills/generate')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ month: '2026-01' });
    expect(gen2.status).toBe(200);
    expect(gen2.body.created).toBe(0);

    const billsRes = await request(app)
      .get(`/api/bills?customer_id=${testCustomerId}&month=2026-01`)
      .set('Authorization', `Bearer ${managerToken}`);
    expect(billsRes.status).toBe(200);
    expect(billsRes.body.data.length).toBe(1);
    const bill = billsRes.body.data[0];
    testBillId = bill.bill_id;
    expect(Number(bill.total_amount)).toBe(1000);
    expect(bill.status).toBe('UNPAID');

    // Overpayment rejected
    const overpay = await request(app)
      .post('/api/payments')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({ bill_id: testBillId, amount: 1500, method: 'CASH' });
    expect(overpay.status).toBe(400);

    // Partial payment -> PARTIAL
    const partPay = await request(app)
      .post('/api/payments')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({ bill_id: testBillId, amount: 400, method: 'CASH' });
    expect(partPay.status).toBe(201);
    expect(partPay.body.bill_status).toBe('PARTIAL');
    expect(Number(partPay.body.bill_balance)).toBe(600);

    // Bill with payment cannot be deleted
    const delBill = await request(app)
      .delete(`/api/bills/${testBillId}`)
      .set('Authorization', `Bearer ${managerToken}`);
    expect(delBill.status).toBe(409);

    // Final payment -> PAID
    const finalPay = await request(app)
      .post('/api/payments')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({ bill_id: testBillId, amount: 600, method: 'BANK' });
    expect(finalPay.status).toBe(201);
    expect(finalPay.body.bill_status).toBe('PAID');
    expect(Number(finalPay.body.bill_balance)).toBe(0);
  });

  it('8. Profit & Reports endpoints return valid structured totals', async () => {
    const dash = await request(app)
      .get('/api/dashboard')
      .set('Authorization', `Bearer ${managerToken}`);
    expect(dash.status).toBe(200);
    expect(dash.body.kpis).toBeDefined();
    expect(dash.body.charts.revenueVsProfit.length).toBe(6);

    const pnl = await request(app)
      .get('/api/reports/profit-loss?from=2026-01-01&to=2026-01-31')
      .set('Authorization', `Bearer ${managerToken}`);
    expect(pnl.status).toBe(200);
    expect(pnl.body.net_profit).toBeCloseTo(
      pnl.body.total_revenue - pnl.body.total_cogs - pnl.body.total_expenses,
      2,
    );

    const csv = await request(app)
      .get('/api/reports/inventory?format=csv')
      .set('Authorization', `Bearer ${managerToken}`);
    expect(csv.status).toBe(200);
    expect(csv.headers['content-type']).toContain('text/csv');
  });
});
