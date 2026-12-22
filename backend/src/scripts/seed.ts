import bcrypt from 'bcryptjs';
import { env } from '../config/env';
import { pool, withTransaction, DbRow, DbResult } from '../config/db';
import { addDays, addMonths, round2, toDateStr, toMonthEnd, toMonthStart } from '../utils/dates';

async function seed(): Promise<void> {
  const passwordHash = await bcrypt.hash(env.SEED_DEFAULT_PASSWORD, 10);

  // Check idempotency: if core catalog & users exist, ensure users exist and exit cleanly
  const [existingUsers] = await pool.query<DbRow[]>('SELECT COUNT(*) AS cnt FROM users');
  const [existingProducts] = await pool.query<DbRow[]>('SELECT COUNT(*) AS cnt FROM products');
  if (Number(existingUsers[0].cnt) > 0 && Number(existingProducts[0].cnt) > 0) {
    console.log('[seed] Database already contains seed data. Skipping (idempotent).');
    await pool.end();
    return;
  }

  const today = toDateStr(new Date());
  const thisMonth = toMonthStart(today);
  const lastMonth = addMonths(thisMonth, -1);
  const twoMonthsAgo = addMonths(thisMonth, -2);

  await withTransaction(async (conn) => {
    console.log('[seed] Seeding users...');
    const usersToCreate = [
      { username: 'admin1', full_name: 'Tariq Mahmood (Admin)', role: 'ADMIN' },
      { username: 'manager1', full_name: 'Usman Siddiqui (Manager)', role: 'MANAGER' },
      { username: 'cashier1', full_name: 'Ayesha Khan (Cashier)', role: 'CASHIER' },
      { username: 'rider1', full_name: 'Bilal Ahmed (Rider)', role: 'DELIVERY' },
      { username: 'rider2', full_name: 'Hamza Raza (Rider)', role: 'DELIVERY' },
    ];
    const userIds: Record<string, number> = {};
    for (const u of usersToCreate) {
      const [res] = await conn.execute<DbResult>(
        `INSERT INTO users (username, full_name, password_hash, role, is_active)
         VALUES (?, ?, ?, ?, TRUE)
         ON DUPLICATE KEY UPDATE user_id = LAST_INSERT_ID(user_id)`,
        [u.username, u.full_name, passwordHash, u.role],
      );
      userIds[u.username] = res.insertId;
    }

    console.log('[seed] Seeding categories...');
    const categoryNames = ['Milk', 'Yogurt', 'Butter', 'Desi Ghee'];
    const catIds: Record<string, number> = {};
    for (const name of categoryNames) {
      const [res] = await conn.execute<DbResult>(
        `INSERT INTO categories (category_name) VALUES (?)
         ON DUPLICATE KEY UPDATE category_id = LAST_INSERT_ID(category_id)`,
        [name],
      );
      catIds[name] = res.insertId;
    }

    console.log('[seed] Seeding 11 products...');
    const productsData = [
      { cat: 'Milk', name: 'Fresh Milk 1L', unit: 'LITRE', sell: 220, cost: 160, reorder: 25, targetStock: 180 },
      { cat: 'Milk', name: 'Full Cream Milk 1L', unit: 'LITRE', sell: 240, cost: 172, reorder: 20, targetStock: 140 },
      { cat: 'Milk', name: 'Skimmed Milk 1L', unit: 'LITRE', sell: 230, cost: 165, reorder: 18, targetStock: 9 }, // LOW alert
      { cat: 'Yogurt', name: 'Plain Yogurt 500g', unit: 'PACK', sell: 140, cost: 100, reorder: 15, targetStock: 75 },
      { cat: 'Yogurt', name: 'Sweet Yogurt 500g', unit: 'PACK', sell: 150, cost: 108, reorder: 12, targetStock: 50 },
      { cat: 'Yogurt', name: 'Raita Dahi 1kg', unit: 'KG', sell: 280, cost: 200, reorder: 10, targetStock: 35 },
      { cat: 'Butter', name: 'Desi Butter 250g', unit: 'PACK', sell: 450, cost: 325, reorder: 12, targetStock: 6 }, // LOW alert
      { cat: 'Butter', name: 'Salted Butter 500g', unit: 'PACK', sell: 850, cost: 620, reorder: 8, targetStock: 26 },
      { cat: 'Desi Ghee', name: 'Desi Ghee 1kg', unit: 'KG', sell: 2200, cost: 1650, reorder: 8, targetStock: 22 },
      { cat: 'Desi Ghee', name: 'Desi Ghee 500g', unit: 'PACK', sell: 1150, cost: 860, reorder: 10, targetStock: 30 },
      { cat: 'Desi Ghee', name: 'Desi Ghee Tin 5kg', unit: 'PIECE', sell: 10500, cost: 7900, reorder: 4, targetStock: 10 },
    ];

    const prodMap: Record<string, { id: number; sell: number; cost: number; targetStock: number }> = {};
    for (const p of productsData) {
      const [res] = await conn.execute<DbResult>(
        `INSERT INTO products (category_id, product_name, unit, selling_price, cost_price, reorder_level, stock_qty, is_active)
         VALUES (?, ?, ?, ?, ?, ?, 0, TRUE)`,
        [catIds[p.cat], p.name, p.unit, p.sell, p.cost, p.reorder],
      );
      prodMap[p.name] = { id: res.insertId, sell: p.sell, cost: p.cost, targetStock: p.targetStock };
    }

    // Seed a few historical price changes
    await conn.execute(
      `INSERT INTO price_history (product_id, old_price, new_price, changed_on, changed_by) VALUES
       (?, 200, 220, DATE_SUB(NOW(), INTERVAL 45 DAY), ?),
       (?, 2100, 2200, DATE_SUB(NOW(), INTERVAL 35 DAY), ?),
       (?, 420, 450, DATE_SUB(NOW(), INTERVAL 20 DAY), ?)`,
      [
        prodMap['Fresh Milk 1L'].id, userIds.manager1,
        prodMap['Desi Ghee 1kg'].id, userIds.admin1,
        prodMap['Desi Butter 250g'].id, userIds.manager1,
      ],
    );

    console.log('[seed] Seeding 4 suppliers...');
    const suppliersData = [
      { name: 'Ravi Valley Dairy Farms', phone: '0300-4455101', city: 'Lahore' },
      { name: 'Al-Noor Buffalo Cooperative', phone: '0321-7788202', city: 'Sahiwal' },
      { name: 'Chenab Organic Milk Co.', phone: '0333-9911303', city: 'Faisalabad' },
      { name: 'Kisan Pure Ghee House', phone: '0345-2233404', city: 'Multan' },
    ];
    const supplierIds: number[] = [];
    for (const s of suppliersData) {
      const [res] = await conn.execute<DbResult>(
        'INSERT INTO suppliers (supplier_name, phone, city) VALUES (?, ?, ?)',
        [s.name, s.phone, s.city],
      );
      supplierIds.push(res.insertId);
    }

    // Purchases that cover all 70 days of deliveries + sales + leave exact current stock
    console.log('[seed] Seeding purchases...');
    const purchasePlans = [
      {
        supplierIdx: 0,
        date: addDays(today, -75),
        invoice: 'RV-2026-101',
        paidRatio: 1,
        items: [
          { name: 'Fresh Milk 1L', qty: 650, cost: 160 },
          { name: 'Full Cream Milk 1L', qty: 300, cost: 172 },
          { name: 'Skimmed Milk 1L', qty: 60, cost: 165 },
        ],
      },
      {
        supplierIdx: 1,
        date: addDays(today, -55),
        invoice: 'AN-2026-204',
        paidRatio: 0.85,
        items: [
          { name: 'Plain Yogurt 500g', qty: 240, cost: 100 },
          { name: 'Sweet Yogurt 500g', qty: 120, cost: 108 },
          { name: 'Raita Dahi 1kg', qty: 90, cost: 200 },
        ],
      },
      {
        supplierIdx: 2,
        date: addDays(today, -35),
        invoice: 'CH-2026-309',
        paidRatio: 0.7,
        items: [
          { name: 'Fresh Milk 1L', qty: 350, cost: 160 },
          { name: 'Desi Butter 250g', qty: 120, cost: 325 },
          { name: 'Salted Butter 500g', qty: 60, cost: 620 },
        ],
      },
      {
        supplierIdx: 3,
        date: addDays(today, -20),
        invoice: 'KP-2026-412',
        paidRatio: 0.6,
        items: [
          { name: 'Desi Ghee 1kg', qty: 50, cost: 1650 },
          { name: 'Desi Ghee 500g', qty: 70, cost: 860 },
          { name: 'Desi Ghee Tin 5kg', qty: 18, cost: 7900 },
        ],
      },
    ];

    const runningStock: Record<string, number> = {};
    for (const k of Object.keys(prodMap)) runningStock[k] = 0;

    for (const pp of purchasePlans) {
      const total = pp.items.reduce((acc, i) => acc + i.qty * i.cost, 0);
      const paid = round2(total * pp.paidRatio);
      const [pRes] = await conn.execute<DbResult>(
        `INSERT INTO purchases (supplier_id, purchase_date, paid_amount, invoice_no, notes)
         VALUES (?, ?, ?, ?, ?)`,
        [supplierIds[pp.supplierIdx], pp.date, paid, pp.invoice, 'Seeded stock purchase'],
      );
      for (const item of pp.items) {
        const p = prodMap[item.name];
        await conn.execute(
          `INSERT INTO purchase_items (purchase_id, product_id, quantity, unit_cost)
           VALUES (?, ?, ?, ?)`,
          [pRes.insertId, p.id, item.qty, item.cost],
        );
        const before = runningStock[item.name];
        const after = before + item.qty;
        runningStock[item.name] = after;
        await conn.execute(
          `INSERT INTO inventory_movements
             (product_id, movement_type, qty_change, stock_before, stock_after, ref_type, ref_id, reason, created_by, created_at)
           VALUES (?, 'PURCHASE', ?, ?, ?, 'PURCHASE', ?, ?, ?, ?)`,
          [p.id, item.qty, before, after, pRes.insertId, `Invoice ${pp.invoice}`, userIds.manager1, `${pp.date} 08:00:00`],
        );
      }
    }

    console.log('[seed] Seeding 3 plans...');
    const plansData = [
      {
        name: 'Family Milk 2L',
        delivery_charge: 300,
        items: [{ prod: 'Fresh Milk 1L', qty: 2 }],
      },
      {
        name: 'Small Family Milk 1L',
        delivery_charge: 200,
        items: [{ prod: 'Full Cream Milk 1L', qty: 1 }],
      },
      {
        name: 'Premium Dairy Combo',
        delivery_charge: 450,
        items: [
          { prod: 'Fresh Milk 1L', qty: 2 },
          { prod: 'Plain Yogurt 500g', qty: 1 },
          { prod: 'Desi Butter 250g', qty: 1 },
        ],
      },
    ];
    const planIds: Record<string, number> = {};
    const planById: Record<number, { name: string; charge: number; items: { prod: string; qty: number }[] }> = {};
    for (const pl of plansData) {
      const [res] = await conn.execute<DbResult>(
        'INSERT INTO plans (plan_name, delivery_charge) VALUES (?, ?)',
        [pl.name, pl.delivery_charge],
      );
      planIds[pl.name] = res.insertId;
      planById[res.insertId] = { name: pl.name, charge: pl.delivery_charge, items: pl.items };
      for (const item of pl.items) {
        await conn.execute(
          'INSERT INTO plan_items (plan_id, product_id, daily_qty) VALUES (?, ?, ?)',
          [res.insertId, prodMap[item.prod].id, item.qty],
        );
      }
    }

    console.log('[seed] Seeding 8 customers (6 monthly, 2 regular)...');
    const customersData = [
      { name: 'Muhammad Ali Raza', phone: '0301-5551001', address: 'House 12, Street 4, Model Town, Lahore', type: 'MONTHLY' },
      { name: 'Fatima Zahra', phone: '0302-5551002', address: 'Flat 3B, Gulberg III, Lahore', type: 'MONTHLY' },
      { name: 'Hassan Tariq', phone: '0303-5551003', address: 'House 45, Block C, DHA Phase 2, Lahore', type: 'MONTHLY' },
      { name: 'Sana Mir', phone: '0304-5551004', address: 'House 8, Johar Town, Lahore', type: 'MONTHLY' },
      { name: 'Imran Qureshi', phone: '0305-5551005', address: 'House 21, Garden Town, Lahore', type: 'MONTHLY' },
      { name: 'Nadia Hussain', phone: '0306-5551006', address: 'House 67, Shadman, Lahore', type: 'MONTHLY' },
      { name: 'Kamran Akmal', phone: '0307-5551007', address: 'Main Market, Gulberg II, Lahore', type: 'REGULAR' },
      { name: 'Zainab Bibi', phone: '0308-5551008', address: 'Cavalry Ground, Lahore', type: 'REGULAR' },
    ];
    const customerIds: number[] = [];
    for (const c of customersData) {
      const [res] = await conn.execute<DbResult>(
        `INSERT INTO customers (full_name, phone, address, customer_type, status)
         VALUES (?, ?, ?, ?, 'ACTIVE')`,
        [c.name, c.phone, c.address, c.type],
      );
      customerIds.push(res.insertId);
    }

    console.log('[seed] Seeding 6 subscriptions...');
    const subStart = addDays(today, -70);
    const subConfigs = [
      { customerIdx: 0, plan: 'Family Milk 2L', rider: userIds.rider1 },
      { customerIdx: 1, plan: 'Small Family Milk 1L', rider: userIds.rider1 },
      { customerIdx: 2, plan: 'Premium Dairy Combo', rider: userIds.rider1 },
      { customerIdx: 3, plan: 'Family Milk 2L', rider: userIds.rider2 },
      { customerIdx: 4, plan: 'Small Family Milk 1L', rider: userIds.rider2 },
      { customerIdx: 5, plan: 'Premium Dairy Combo', rider: userIds.rider2 },
    ];
    const subscriptions: { id: number; customerId: number; planId: number; riderId: number }[] = [];
    for (const sc of subConfigs) {
      const planId = planIds[sc.plan];
      const [res] = await conn.execute<DbResult>(
        `INSERT INTO subscriptions (customer_id, plan_id, start_date, end_date, status)
         VALUES (?, ?, ?, NULL, 'ACTIVE')`,
        [customerIds[sc.customerIdx], planId, subStart],
      );
      subscriptions.push({
        id: res.insertId,
        customerId: customerIds[sc.customerIdx],
        planId,
        riderId: sc.rider,
      });
    }

    console.log('[seed] Seeding 70 days of deliveries (~6% missed, today pending)...');
    let counter = 0;
    for (let dayOffset = -69; dayOffset <= 0; dayOffset++) {
      const dateStr = addDays(today, dayOffset);
      const isToday = dayOffset === 0;
      for (const sub of subscriptions) {
        counter++;
        // Deterministic ~6% missed rate (every 17th delivery)
        const isMissed = !isToday && counter % 17 === 0;
        const status = isToday ? 'PENDING' : isMissed ? 'MISSED' : 'DELIVERED';
        const actualTime = status === 'DELIVERED' ? `${dateStr} 07:${String(10 + (counter % 45)).padStart(2, '0')}:00` : null;
        const remarks = status === 'MISSED' ? 'Customer not available at doorstep' : null;

        const [dRes] = await conn.execute<DbResult>(
          `INSERT INTO deliveries (subscription_id, delivery_date, status, delivery_user_id, actual_time, remarks)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [sub.id, dateStr, status, sub.riderId, actualTime, remarks],
        );

        const planDef = planById[sub.planId];
        for (const item of planDef.items) {
          const p = prodMap[item.prod];
          await conn.execute(
            `INSERT INTO delivery_items (delivery_id, product_id, quantity, unit_price)
             VALUES (?, ?, ?, ?)`,
            [dRes.insertId, p.id, item.qty, p.sell],
          );
          if (status === 'DELIVERED') {
            runningStock[item.prod] = Math.max(0, runningStock[item.prod] - item.qty);
          }
        }
      }
    }

    console.log('[seed] Seeding walk-in & additional sales...');
    const walkinMethods = ['CASH', 'CARD', 'MOBILE', 'BANK'];
    const walkinCatalog = [
      'Fresh Milk 1L',
      'Full Cream Milk 1L',
      'Skimmed Milk 1L',
      'Plain Yogurt 500g',
      'Sweet Yogurt 500g',
      'Raita Dahi 1kg',
      'Desi Butter 250g',
      'Salted Butter 500g',
      'Desi Ghee 1kg',
      'Desi Ghee 500g',
      'Desi Ghee Tin 5kg',
    ];

    // 45 walk-in sales spread across the last 65 days (including 4 today!)
    for (let i = 0; i < 45; i++) {
      const daysBack = i < 4 ? 0 : (i * 3) % 65;
      const saleDate = addDays(today, -daysBack);
      const method = walkinMethods[i % walkinMethods.length];
      const primary = walkinCatalog[i % walkinCatalog.length];
      const qty1 = primary.includes('Ghee Tin') ? 1 : 1 + (i % 3);
      const discount = i % 5 === 0 ? 50 : 0;

      const [sRes] = await conn.execute<DbResult>(
        `INSERT INTO sales (sale_type, customer_id, sale_date, discount, payment_method, created_by)
         VALUES ('WALKIN', NULL, ?, ?, ?, ?)`,
        [saleDate, discount, method, userIds.cashier1],
      );
      await conn.execute(
        `INSERT INTO sale_items (sale_id, product_id, quantity, unit_price)
         VALUES (?, ?, ?, ?)`,
        [sRes.insertId, prodMap[primary].id, qty1, prodMap[primary].sell],
      );
      runningStock[primary] = Math.max(0, runningStock[primary] - qty1);

      if (i % 2 === 0) {
        const second = walkinCatalog[(i + 3) % 8];
        const qty2 = 1 + (i % 2);
        await conn.execute(
          `INSERT INTO sale_items (sale_id, product_id, quantity, unit_price)
           VALUES (?, ?, ?, ?)`,
          [sRes.insertId, prodMap[second].id, qty2, prodMap[second].sell],
        );
        runningStock[second] = Math.max(0, runningStock[second] - qty2);
      }
    }

    // 18 additional purchases for monthly customers across twoMonthsAgo, lastMonth, and thisMonth
    const extraMonths = [
      addDays(twoMonthsAgo, 10),
      addDays(twoMonthsAgo, 18),
      addDays(lastMonth, 5),
      addDays(lastMonth, 12),
      addDays(lastMonth, 20),
      addDays(today, -2),
    ];
    for (let i = 0; i < 18; i++) {
      const custIdx = i % 6;
      const saleDate = extraMonths[i % extraMonths.length];
      const prodName = i % 3 === 0 ? 'Desi Ghee 500g' : i % 3 === 1 ? 'Sweet Yogurt 500g' : 'Salted Butter 500g';
      const qty = 1 + (i % 2);
      const discount = i % 4 === 0 ? 40 : 0;

      const [sRes] = await conn.execute<DbResult>(
        `INSERT INTO sales (sale_type, customer_id, sale_date, discount, payment_method, created_by)
         VALUES ('ADDITIONAL', ?, ?, ?, NULL, ?)`,
        [customerIds[custIdx], saleDate, discount, userIds.cashier1],
      );
      await conn.execute(
        `INSERT INTO sale_items (sale_id, product_id, quantity, unit_price)
         VALUES (?, ?, ?, ?)`,
        [sRes.insertId, prodMap[prodName].id, qty, prodMap[prodName].sell],
      );
      runningStock[prodName] = Math.max(0, runningStock[prodName] - qty);
    }

    // Set final realistic stock quantities (keeping Skimmed Milk & Desi Butter below reorder_level)
    console.log('[seed] Updating product stock levels...');
    for (const p of productsData) {
      await conn.execute(
        'UPDATE products SET stock_qty = ? WHERE product_id = ?',
        [p.targetStock, prodMap[p.name].id],
      );
    }

    // Generate bills for the last two full months using exact business formula
    console.log('[seed] Generating bills and payments for last 2 months...');
    for (const monthStart of [twoMonthsAgo, lastMonth]) {
      const monthEnd = toMonthEnd(monthStart);
      for (let idx = 0; idx < 6; idx++) {
        const custId = customerIds[idx];
        const [delivRows] = await conn.query<DbRow[]>(
          `SELECT COALESCE(SUM(di.quantity * di.unit_price), 0) AS total
           FROM deliveries d
           JOIN subscriptions s ON s.subscription_id = d.subscription_id
           JOIN delivery_items di ON di.delivery_id = d.delivery_id
           WHERE s.customer_id = ?
             AND d.status = 'DELIVERED'
             AND d.delivery_date BETWEEN ? AND ?`,
          [custId, monthStart, monthEnd],
        );
        const [addRows] = await conn.query<DbRow[]>(
          `SELECT
             COALESCE(SUM(item_sum), 0) AS gross,
             COALESCE(SUM(discount), 0) AS disc
           FROM (
             SELECT s.sale_id, s.discount, COALESCE(SUM(si.quantity * si.unit_price), 0) AS item_sum
             FROM sales s
             LEFT JOIN sale_items si ON si.sale_id = s.sale_id
             WHERE s.sale_type = 'ADDITIONAL'
               AND s.customer_id = ?
               AND s.sale_date BETWEEN ? AND ?
             GROUP BY s.sale_id, s.discount
           ) t`,
          [custId, monthStart, monthEnd],
        );
        const [chargeRows] = await conn.query<DbRow[]>(
          `SELECT COALESCE(MAX(p.delivery_charge), 0) AS charge
           FROM subscriptions s
           JOIN plans p ON p.plan_id = s.plan_id
           WHERE s.customer_id = ?
             AND s.start_date <= ?
             AND (s.end_date IS NULL OR s.end_date >= ?)
             AND EXISTS (
               SELECT 1 FROM deliveries d
               WHERE d.subscription_id = s.subscription_id
                 AND d.status = 'DELIVERED'
                 AND d.delivery_date BETWEEN ? AND ?
             )`,
          [custId, monthEnd, monthStart, monthStart, monthEnd],
        );

        const delivTotal = Number(delivRows[0].total ?? 0);
        const addTotal = Number(addRows[0].gross ?? 0) - Number(addRows[0].disc ?? 0);
        const deliveryCharge = Number(chargeRows[0].charge ?? 0);
        const billTotal = round2(delivTotal + addTotal + deliveryCharge);
        if (billTotal <= 0) continue;

        let paidAmount = 0;
        let status: 'UNPAID' | 'PARTIAL' | 'PAID' = 'UNPAID';
        if (monthStart === twoMonthsAgo) {
          // Mostly PAID, one PARTIAL
          if (idx === 4) {
            paidAmount = round2(billTotal * 0.5);
            status = 'PARTIAL';
          } else if (idx === 5) {
            paidAmount = 0;
            status = 'UNPAID';
          } else {
            paidAmount = billTotal;
            status = 'PAID';
          }
        } else {
          // Last month: mix of PAID, PARTIAL, UNPAID for aging buckets
          if (idx <= 1) {
            paidAmount = billTotal;
            status = 'PAID';
          } else if (idx <= 3) {
            paidAmount = round2(billTotal * 0.4);
            status = 'PARTIAL';
          } else {
            paidAmount = 0;
            status = 'UNPAID';
          }
        }

        const [bRes] = await conn.execute<DbResult>(
          `INSERT INTO bills (customer_id, bill_month, delivery_charge, total_amount, paid_amount, status)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [custId, monthStart, deliveryCharge, billTotal, paidAmount, status],
        );

        if (paidAmount > 0) {
          const payDate = addDays(toMonthEnd(monthStart), 3);
          const safePayDate = payDate > today ? today : payDate;
          const method = idx % 3 === 0 ? 'CASH' : idx % 3 === 1 ? 'BANK' : 'MOBILE';
          await conn.execute(
            `INSERT INTO payments (bill_id, payment_date, amount, method, recorded_by)
             VALUES (?, ?, ?, ?, ?)`,
            [bRes.insertId, safePayDate, paidAmount, method, userIds.cashier1],
          );
        }
      }
    }

    console.log('[seed] Seeding 3 months of expenses...');
    const expenseTemplates = [
      { category: 'Shop Rent', amount: 45000, desc: 'Monthly shop rent - Main Boulevard' },
      { category: 'Salaries', amount: 65000, desc: 'Rider & helper monthly salaries' },
      { category: 'Electricity', amount: 18500, desc: 'Chillers & cold storage electricity bill' },
      { category: 'Fuel', amount: 12000, desc: 'Delivery bikes fuel allowance' },
      { category: 'Packaging', amount: 6500, desc: 'Bottles, caps, butter paper & yogurt tubs' },
    ];
    for (const mStart of [twoMonthsAgo, lastMonth, thisMonth]) {
      for (let i = 0; i < expenseTemplates.length; i++) {
        const exp = expenseTemplates[i];
        const eDate = addDays(mStart, Math.min(2 + i * 3, 18));
        const finalDate = eDate > today ? today : eDate;
        const amt = exp.category === 'Electricity' ? exp.amount + (mStart === thisMonth ? -1200 : 800) : exp.amount;
        await conn.execute(
          `INSERT INTO expenses (expense_date, category, amount, description, created_by)
           VALUES (?, ?, ?, ?, ?)`,
          [finalDate, exp.category, amt, exp.desc, userIds.manager1],
        );
      }
    }

    await conn.execute(
      `INSERT INTO audit_logs (user_id, action, entity_type, entity_id, details)
       VALUES (?, 'SEED_INITIALIZED', 'SYSTEM', NULL, ?)`,
      [userIds.admin1, JSON.stringify({ note: 'Initial demo dataset loaded' })],
    );
  });

  console.log('[seed] Seed completed successfully!');
  await pool.end();
}

seed().catch((err) => {
  console.error('[seed] Seed failed:', err);
  process.exit(1);
});
