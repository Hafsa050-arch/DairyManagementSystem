-- ============================================================================
-- Dairy Shop Management System (DSMS) - Initial Schema (MySQL 8.0, 3NF/BCNF)
-- 17 domain tables + users + inventory_movements + audit_logs
-- ============================================================================

-- App Users (RBAC)
CREATE TABLE IF NOT EXISTS users (
  user_id INT AUTO_INCREMENT PRIMARY KEY,
  username VARCHAR(50) NOT NULL UNIQUE,
  full_name VARCHAR(120) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('ADMIN','MANAGER','CASHIER','DELIVERY') NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  last_activity_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_users_role (role),
  INDEX idx_users_active (is_active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 1. suppliers
CREATE TABLE IF NOT EXISTS suppliers (
  supplier_id INT AUTO_INCREMENT PRIMARY KEY,
  supplier_name VARCHAR(120) NOT NULL,
  phone VARCHAR(30) NOT NULL,
  city VARCHAR(80) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_suppliers_name (supplier_name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. categories
CREATE TABLE IF NOT EXISTS categories (
  category_id INT AUTO_INCREMENT PRIMARY KEY,
  category_name VARCHAR(80) NOT NULL UNIQUE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. products
CREATE TABLE IF NOT EXISTS products (
  product_id INT AUTO_INCREMENT PRIMARY KEY,
  category_id INT NOT NULL,
  product_name VARCHAR(120) NOT NULL UNIQUE,
  unit VARCHAR(10) NOT NULL,
  selling_price DECIMAL(12,2) NOT NULL,
  cost_price DECIMAL(12,2) NOT NULL,
  reorder_level DECIMAL(12,3) NOT NULL DEFAULT 10,
  stock_qty DECIMAL(12,3) NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_products_category FOREIGN KEY (category_id) REFERENCES categories(category_id) ON DELETE RESTRICT,
  CONSTRAINT chk_products_unit CHECK (unit IN ('LITRE','KG','PIECE','PACK')),
  CONSTRAINT chk_products_selling_price CHECK (selling_price > 0),
  CONSTRAINT chk_products_cost_price CHECK (cost_price > 0),
  CONSTRAINT chk_products_reorder_level CHECK (reorder_level >= 0),
  CONSTRAINT chk_products_stock_qty CHECK (stock_qty >= 0),
  INDEX idx_products_category (category_id),
  INDEX idx_products_active (is_active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. price_history
CREATE TABLE IF NOT EXISTS price_history (
  history_id INT AUTO_INCREMENT PRIMARY KEY,
  product_id INT NOT NULL,
  old_price DECIMAL(12,2) NOT NULL,
  new_price DECIMAL(12,2) NOT NULL,
  changed_on DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  changed_by INT NULL,
  CONSTRAINT fk_price_history_product FOREIGN KEY (product_id) REFERENCES products(product_id) ON DELETE RESTRICT,
  CONSTRAINT fk_price_history_user FOREIGN KEY (changed_by) REFERENCES users(user_id) ON DELETE SET NULL,
  INDEX idx_price_history_product (product_id),
  INDEX idx_price_history_changed_on (changed_on)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. purchases
CREATE TABLE IF NOT EXISTS purchases (
  purchase_id INT AUTO_INCREMENT PRIMARY KEY,
  supplier_id INT NOT NULL,
  purchase_date DATE NOT NULL,
  paid_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
  invoice_no VARCHAR(80) NULL,
  notes VARCHAR(255) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_purchases_supplier FOREIGN KEY (supplier_id) REFERENCES suppliers(supplier_id) ON DELETE RESTRICT,
  CONSTRAINT chk_purchases_paid_amount CHECK (paid_amount >= 0),
  INDEX idx_purchases_supplier (supplier_id),
  INDEX idx_purchases_date (purchase_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. purchase_items
CREATE TABLE IF NOT EXISTS purchase_items (
  item_id INT AUTO_INCREMENT PRIMARY KEY,
  purchase_id INT NOT NULL,
  product_id INT NOT NULL,
  quantity DECIMAL(12,3) NOT NULL,
  unit_cost DECIMAL(12,2) NOT NULL,
  CONSTRAINT fk_purchase_items_purchase FOREIGN KEY (purchase_id) REFERENCES purchases(purchase_id) ON DELETE CASCADE,
  CONSTRAINT fk_purchase_items_product FOREIGN KEY (product_id) REFERENCES products(product_id) ON DELETE RESTRICT,
  CONSTRAINT chk_purchase_items_qty CHECK (quantity > 0),
  CONSTRAINT chk_purchase_items_cost CHECK (unit_cost > 0),
  INDEX idx_purchase_items_purchase (purchase_id),
  INDEX idx_purchase_items_product (product_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 7. customers
CREATE TABLE IF NOT EXISTS customers (
  customer_id INT AUTO_INCREMENT PRIMARY KEY,
  full_name VARCHAR(120) NOT NULL,
  phone VARCHAR(30) NOT NULL UNIQUE,
  address VARCHAR(255) NOT NULL,
  customer_type VARCHAR(15) NOT NULL DEFAULT 'MONTHLY',
  status VARCHAR(15) NOT NULL DEFAULT 'ACTIVE',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT chk_customers_type CHECK (customer_type IN ('MONTHLY','REGULAR')),
  CONSTRAINT chk_customers_status CHECK (status IN ('ACTIVE','SUSPENDED','CLOSED')),
  INDEX idx_customers_status (status),
  INDEX idx_customers_type (customer_type)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 8. plans
CREATE TABLE IF NOT EXISTS plans (
  plan_id INT AUTO_INCREMENT PRIMARY KEY,
  plan_name VARCHAR(100) NOT NULL UNIQUE,
  delivery_charge DECIMAL(12,2) NOT NULL DEFAULT 0,
  CONSTRAINT chk_plans_delivery_charge CHECK (delivery_charge >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 9. plan_items
CREATE TABLE IF NOT EXISTS plan_items (
  plan_item_id INT AUTO_INCREMENT PRIMARY KEY,
  plan_id INT NOT NULL,
  product_id INT NOT NULL,
  daily_qty DECIMAL(12,3) NOT NULL,
  CONSTRAINT fk_plan_items_plan FOREIGN KEY (plan_id) REFERENCES plans(plan_id) ON DELETE CASCADE,
  CONSTRAINT fk_plan_items_product FOREIGN KEY (product_id) REFERENCES products(product_id) ON DELETE RESTRICT,
  CONSTRAINT chk_plan_items_daily_qty CHECK (daily_qty > 0),
  UNIQUE KEY uq_plan_product (plan_id, product_id),
  INDEX idx_plan_items_plan (plan_id),
  INDEX idx_plan_items_product (product_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 10. subscriptions
-- Business rule: a customer can have only one ACTIVE subscription at a time.
-- Enforced in MySQL 8.0 using a stored generated column + UNIQUE index (MySQL equivalent of partial unique index).
CREATE TABLE IF NOT EXISTS subscriptions (
  subscription_id INT AUTO_INCREMENT PRIMARY KEY,
  customer_id INT NOT NULL,
  plan_id INT NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NULL,
  status VARCHAR(15) NOT NULL DEFAULT 'ACTIVE',
  active_customer_id INT GENERATED ALWAYS AS (CASE WHEN status = 'ACTIVE' THEN customer_id ELSE NULL END) STORED,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_subscriptions_customer FOREIGN KEY (customer_id) REFERENCES customers(customer_id) ON DELETE RESTRICT,
  CONSTRAINT fk_subscriptions_plan FOREIGN KEY (plan_id) REFERENCES plans(plan_id) ON DELETE RESTRICT,
  CONSTRAINT chk_subscriptions_status CHECK (status IN ('ACTIVE','PAUSED','CANCELLED')),
  CONSTRAINT chk_subscriptions_dates CHECK (end_date IS NULL OR end_date >= start_date),
  UNIQUE KEY uq_one_active_subscription_per_customer (active_customer_id),
  INDEX idx_subscriptions_customer (customer_id),
  INDEX idx_subscriptions_plan (plan_id),
  INDEX idx_subscriptions_status (status),
  INDEX idx_subscriptions_dates (start_date, end_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 11. deliveries
CREATE TABLE IF NOT EXISTS deliveries (
  delivery_id INT AUTO_INCREMENT PRIMARY KEY,
  subscription_id INT NOT NULL,
  delivery_date DATE NOT NULL,
  status VARCHAR(15) NOT NULL DEFAULT 'PENDING',
  delivery_user_id INT NULL,
  actual_time DATETIME NULL,
  remarks VARCHAR(255) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_deliveries_subscription FOREIGN KEY (subscription_id) REFERENCES subscriptions(subscription_id) ON DELETE RESTRICT,
  CONSTRAINT fk_deliveries_user FOREIGN KEY (delivery_user_id) REFERENCES users(user_id) ON DELETE SET NULL,
  CONSTRAINT chk_deliveries_status CHECK (status IN ('PENDING','DELIVERED','MISSED')),
  UNIQUE KEY uq_delivery_sub_date (subscription_id, delivery_date),
  INDEX idx_deliveries_subscription (subscription_id),
  INDEX idx_deliveries_date (delivery_date),
  INDEX idx_deliveries_status (status),
  INDEX idx_deliveries_user (delivery_user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 12. delivery_items
CREATE TABLE IF NOT EXISTS delivery_items (
  item_id INT AUTO_INCREMENT PRIMARY KEY,
  delivery_id INT NOT NULL,
  product_id INT NOT NULL,
  quantity DECIMAL(12,3) NOT NULL,
  unit_price DECIMAL(12,2) NOT NULL,
  CONSTRAINT fk_delivery_items_delivery FOREIGN KEY (delivery_id) REFERENCES deliveries(delivery_id) ON DELETE CASCADE,
  CONSTRAINT fk_delivery_items_product FOREIGN KEY (product_id) REFERENCES products(product_id) ON DELETE RESTRICT,
  CONSTRAINT chk_delivery_items_qty CHECK (quantity > 0),
  CONSTRAINT chk_delivery_items_price CHECK (unit_price >= 0),
  INDEX idx_delivery_items_delivery (delivery_id),
  INDEX idx_delivery_items_product (product_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 13. sales
CREATE TABLE IF NOT EXISTS sales (
  sale_id INT AUTO_INCREMENT PRIMARY KEY,
  sale_type VARCHAR(15) NOT NULL,
  customer_id INT NULL,
  sale_date DATE NOT NULL,
  discount DECIMAL(12,2) NOT NULL DEFAULT 0,
  payment_method VARCHAR(15) NULL,
  created_by INT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_sales_customer FOREIGN KEY (customer_id) REFERENCES customers(customer_id) ON DELETE RESTRICT,
  CONSTRAINT fk_sales_created_by FOREIGN KEY (created_by) REFERENCES users(user_id) ON DELETE SET NULL,
  CONSTRAINT chk_sales_type CHECK (sale_type IN ('WALKIN','ADDITIONAL')),
  CONSTRAINT chk_sales_discount CHECK (discount >= 0),
  CONSTRAINT chk_sales_payment_method CHECK (payment_method IS NULL OR payment_method IN ('CASH','CARD','MOBILE','BANK')),
  CONSTRAINT chk_sales_customer_rule CHECK ((sale_type = 'WALKIN' AND customer_id IS NULL) OR (sale_type = 'ADDITIONAL' AND customer_id IS NOT NULL)),
  INDEX idx_sales_customer (customer_id),
  INDEX idx_sales_date (sale_date),
  INDEX idx_sales_type (sale_type)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 14. sale_items
CREATE TABLE IF NOT EXISTS sale_items (
  item_id INT AUTO_INCREMENT PRIMARY KEY,
  sale_id INT NOT NULL,
  product_id INT NOT NULL,
  quantity DECIMAL(12,3) NOT NULL,
  unit_price DECIMAL(12,2) NOT NULL,
  CONSTRAINT fk_sale_items_sale FOREIGN KEY (sale_id) REFERENCES sales(sale_id) ON DELETE CASCADE,
  CONSTRAINT fk_sale_items_product FOREIGN KEY (product_id) REFERENCES products(product_id) ON DELETE RESTRICT,
  CONSTRAINT chk_sale_items_qty CHECK (quantity > 0),
  CONSTRAINT chk_sale_items_price CHECK (unit_price >= 0),
  INDEX idx_sale_items_sale (sale_id),
  INDEX idx_sale_items_product (product_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 15. bills
CREATE TABLE IF NOT EXISTS bills (
  bill_id INT AUTO_INCREMENT PRIMARY KEY,
  customer_id INT NOT NULL,
  bill_month DATE NOT NULL,
  delivery_charge DECIMAL(12,2) NOT NULL DEFAULT 0,
  total_amount DECIMAL(12,2) NOT NULL,
  paid_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
  status VARCHAR(15) NOT NULL DEFAULT 'UNPAID',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_bills_customer FOREIGN KEY (customer_id) REFERENCES customers(customer_id) ON DELETE RESTRICT,
  CONSTRAINT chk_bills_status CHECK (status IN ('UNPAID','PARTIAL','PAID')),
  CONSTRAINT chk_bills_amounts CHECK (total_amount > 0 AND paid_amount >= 0 AND paid_amount <= total_amount),
  UNIQUE KEY uq_bill_customer_month (customer_id, bill_month),
  INDEX idx_bills_customer (customer_id),
  INDEX idx_bills_month (bill_month),
  INDEX idx_bills_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 16. payments
CREATE TABLE IF NOT EXISTS payments (
  payment_id INT AUTO_INCREMENT PRIMARY KEY,
  bill_id INT NOT NULL,
  payment_date DATE NOT NULL,
  amount DECIMAL(12,2) NOT NULL,
  method VARCHAR(15) NOT NULL,
  recorded_by INT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_payments_bill FOREIGN KEY (bill_id) REFERENCES bills(bill_id) ON DELETE RESTRICT,
  CONSTRAINT fk_payments_user FOREIGN KEY (recorded_by) REFERENCES users(user_id) ON DELETE SET NULL,
  CONSTRAINT chk_payments_amount CHECK (amount > 0),
  CONSTRAINT chk_payments_method CHECK (method IN ('CASH','CARD','MOBILE','BANK')),
  INDEX idx_payments_bill (bill_id),
  INDEX idx_payments_date (payment_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 17. expenses
CREATE TABLE IF NOT EXISTS expenses (
  expense_id INT AUTO_INCREMENT PRIMARY KEY,
  expense_date DATE NOT NULL,
  category VARCHAR(80) NOT NULL,
  amount DECIMAL(12,2) NOT NULL,
  description VARCHAR(255) NULL,
  created_by INT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_expenses_user FOREIGN KEY (created_by) REFERENCES users(user_id) ON DELETE SET NULL,
  CONSTRAINT chk_expenses_amount CHECK (amount > 0),
  INDEX idx_expenses_date (expense_date),
  INDEX idx_expenses_category (category)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Stock Movement Ledger (audit trail for every inventory change)
CREATE TABLE IF NOT EXISTS inventory_movements (
  movement_id INT AUTO_INCREMENT PRIMARY KEY,
  product_id INT NOT NULL,
  movement_type VARCHAR(20) NOT NULL,
  qty_change DECIMAL(12,3) NOT NULL,
  stock_before DECIMAL(12,3) NOT NULL,
  stock_after DECIMAL(12,3) NOT NULL,
  ref_type VARCHAR(30) NULL,
  ref_id INT NULL,
  reason VARCHAR(255) NULL,
  created_by INT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_inv_mov_product FOREIGN KEY (product_id) REFERENCES products(product_id) ON DELETE RESTRICT,
  CONSTRAINT fk_inv_mov_user FOREIGN KEY (created_by) REFERENCES users(user_id) ON DELETE SET NULL,
  CONSTRAINT chk_inv_mov_type CHECK (movement_type IN ('PURCHASE','SALE','DELIVERY','ADJUSTMENT')),
  INDEX idx_inv_mov_product (product_id),
  INDEX idx_inv_mov_created_at (created_at),
  INDEX idx_inv_mov_type (movement_type)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Audit Logs (price changes, stock adjustments, payments, bill creation)
CREATE TABLE IF NOT EXISTS audit_logs (
  audit_id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NULL,
  action VARCHAR(60) NOT NULL,
  entity_type VARCHAR(40) NOT NULL,
  entity_id INT NULL,
  details JSON NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_audit_user FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE SET NULL,
  INDEX idx_audit_entity (entity_type, entity_id),
  INDEX idx_audit_created_at (created_at),
  INDEX idx_audit_action (action)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
