# DSMS Entity-Relationship Diagram (3NF / BCNF)

All 17 domain tables plus app security/audit tables (`users`, `inventory_movements`, `audit_logs`).

```mermaid
erDiagram
    users {
        int user_id PK
        varchar username UK
        varchar full_name
        varchar password_hash
        enum role
        boolean is_active
        datetime last_activity_at
    }

    suppliers {
        int supplier_id PK
        varchar supplier_name
        varchar phone
        varchar city
    }

    categories {
        int category_id PK
        varchar category_name UK
    }

    products {
        int product_id PK
        int category_id FK
        varchar product_name UK
        varchar unit
        decimal selling_price
        decimal cost_price
        decimal reorder_level
        decimal stock_qty
        boolean is_active
    }

    price_history {
        int history_id PK
        int product_id FK
        decimal old_price
        decimal new_price
        datetime changed_on
        int changed_by FK
    }

    purchases {
        int purchase_id PK
        int supplier_id FK
        date purchase_date
        decimal paid_amount
        varchar invoice_no
    }

    purchase_items {
        int item_id PK
        int purchase_id FK
        int product_id FK
        decimal quantity
        decimal unit_cost
    }

    customers {
        int customer_id PK
        varchar full_name
        varchar phone UK
        varchar address
        varchar customer_type
        varchar status
    }

    plans {
        int plan_id PK
        varchar plan_name UK
        decimal delivery_charge
    }

    plan_items {
        int plan_item_id PK
        int plan_id FK
        int product_id FK
        decimal daily_qty
    }

    subscriptions {
        int subscription_id PK
        int customer_id FK
        int plan_id FK
        date start_date
        date end_date
        varchar status
        int active_customer_id UK
    }

    deliveries {
        int delivery_id PK
        int subscription_id FK
        date delivery_date
        varchar status
        int delivery_user_id FK
        datetime actual_time
        varchar remarks
    }

    delivery_items {
        int item_id PK
        int delivery_id FK
        int product_id FK
        decimal quantity
        decimal unit_price
    }

    sales {
        int sale_id PK
        varchar sale_type
        int customer_id FK
        date sale_date
        decimal discount
        varchar payment_method
        int created_by FK
    }

    sale_items {
        int item_id PK
        int sale_id FK
        int product_id FK
        decimal quantity
        decimal unit_price
    }

    bills {
        int bill_id PK
        int customer_id FK
        date bill_month
        decimal delivery_charge
        decimal total_amount
        decimal paid_amount
        varchar status
    }

    payments {
        int payment_id PK
        int bill_id FK
        date payment_date
        decimal amount
        varchar method
        int recorded_by FK
    }

    expenses {
        int expense_id PK
        date expense_date
        varchar category
        decimal amount
        varchar description
        int created_by FK
    }

    inventory_movements {
        int movement_id PK
        int product_id FK
        varchar movement_type
        decimal qty_change
        decimal stock_before
        decimal stock_after
        varchar ref_type
        int ref_id
        varchar reason
        int created_by FK
    }

    audit_logs {
        int audit_id PK
        int user_id FK
        varchar action
        varchar entity_type
        int entity_id
        json details
        datetime created_at
    }

    categories ||--o{ products : classifies
    products ||--o{ price_history : tracks
    suppliers ||--o{ purchases : supplies
    purchases ||--|{ purchase_items : contains
    products ||--o{ purchase_items : purchased_in
    customers ||--o{ subscriptions : holds
    plans ||--o{ subscriptions : defines
    plans ||--|{ plan_items : includes
    products ||--o{ plan_items : included_in
    subscriptions ||--o{ deliveries : schedules
    users ||--o{ deliveries : assigned_to
    deliveries ||--|{ delivery_items : delivers
    products ||--o{ delivery_items : delivered_in
    customers ||--o{ sales : additional_purchases
    sales ||--|{ sale_items : contains
    products ||--o{ sale_items : sold_in
    customers ||--o{ bills : billed_monthly
    bills ||--o{ payments : settled_by
    products ||--o{ inventory_movements : ledger_for
    users ||--o{ audit_logs : performs
```
