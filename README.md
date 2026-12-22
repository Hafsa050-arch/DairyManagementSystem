# Dairy Shop Management System (DSMS)

A complete, full-stack web application for managing a dairy shop selling Milk, Yogurt, Butter, and Desi Ghee — covering suppliers, inventory, monthly subscriptions, daily deliveries, walk-in POS, additional purchases, billing, partial payments, expenses, profit analysis, dashboards, and 10 exportable reports.

> **Database Note (Deviation from original spec):** PostgreSQL and Docker were not installed on the target machine, while **MySQL 8.0** was already installed and running locally. Per the user's choice, the backend uses **MySQL 8.0** (`mysql2/promise` with parameterized queries, InnoDB transactions, CHECK constraints, and stored generated unique indexes) and `docker-compose.yml` configures MySQL 8.0 + phpMyAdmin. All 17 domain tables, 3NF/BCNF structure, and every business rule are strictly preserved.

## Prerequisites
- **Node.js 20+** and **npm**
- **MySQL 8.0+** (local service OR via `docker compose up -d`)

## Quick Start

### Start on Windows
Double-click `Start DSMS.bat` whenever you want to run the existing frontend and backend. It opens their terminal windows, waits for the local services, and opens the website:
- Frontend: `http://127.0.0.1:5173/`
- Backend API: `http://127.0.0.1:4000/api`

These are local development URLs; they work only while this computer is on and the servers are running. The launcher does not run database migrations or seeds.

### 1. Database Setup
Either use your running local MySQL 8.0 server, OR start MySQL + phpMyAdmin via Docker:
```bash
docker compose up -d
```

### 2. Backend Setup
```bash
cd backend
cp .env.example .env
# Edit .env with your MySQL DB_USER, DB_PASSWORD, and a strong JWT_SECRET
npm install
npm run migrate
npm run seed
npm run dev
```
The API runs at `http://localhost:4000/api`.

### 3. Frontend Setup
```bash
cd frontend
npm install
npm run dev
```
The web app runs at `http://localhost:5173`.

### Railway Hosting
The repository includes a Docker deployment that serves the frontend and API from one public web service. A separate MySQL 8.0 service is required. The `mysql` folder contains a MySQL 8.0 image that generates a private CA and a hostname-verified server certificate at startup; keep its Railway private networking enabled and attach a persistent volume at `/var/lib/mysql`. Do not commit deployment credentials or copy the local database to Railway.

For the database service, set `MYSQL_DATABASE=dsms`, `MYSQL_USER=dsms_user`, and unique private values for `MYSQL_ROOT_PASSWORD` and `MYSQL_PASSWORD`. For the web service, set `DB_HOST` to a Railway variable reference for the MySQL service's `RAILWAY_PRIVATE_DOMAIN`, `DB_PORT=3306`, and reference its `MYSQL_USER`, `MYSQL_PASSWORD`, and `MYSQL_DATABASE` for `DB_USER`, `DB_PASSWORD`, and `DB_NAME`. Use `DB_TLS_MODE=verify`; do not use local-only mode for cloud hosting. Copy the public CA certificate printed in the MySQL service logs into the web service's `DB_SSL_CA_CONTENT` variable.

Set unique, private values for `JWT_SECRET` and `SEED_DEFAULT_PASSWORD` in Railway before deploying. Production refuses the example defaults. The deployment start script applies unapplied migrations and seeds an empty demo database idempotently. Railway Trial credits are temporary; ongoing availability depends on the account's current plan and remaining usage.

## Default Seed Logins
Password is read from `SEED_DEFAULT_PASSWORD` in `backend/.env` (default: `Dairy@123`).

| Role | Username | Lands On |
|------|----------|----------|
| ADMIN | `admin1` | Dashboard |
| MANAGER | `manager1` | Dashboard |
| CASHIER | `cashier1` | POS (Walk-in) |
| DELIVERY | `rider1`, `rider2` | My Deliveries |

## Running Tests

### Backend API Tests (Vitest + Supertest)
```bash
cd backend
npm test
```

### Frontend End-to-End Tests (Playwright)
With both backend and frontend running:
```bash
cd frontend
npx playwright install chromium
npm run test:e2e
```

## Project Structure
```
dsms/
├── backend/
│   ├── migrations/001_init_schema.sql
│   ├── src/
│   │   ├── config/          # env validation & mysql2 pool/withTransaction
│   │   ├── middleware/      # JWT auth + RBAC + idle expiry, Zod, error handler
│   │   ├── routes/          # Express REST routers under /api
│   │   ├── services/        # Transactional business logic (1 file per module)
│   │   ├── scripts/         # migrate.ts & idempotent seed.ts
│   │   └── utils/           # errors, dates, pagination, audit, CSV
│   └── tests/api.test.ts
├── frontend/
│   ├── src/
│   │   ├── components/      # Layout, sidebar, UI primitives, Toast
│   │   ├── lib/             # api client, PKR/date formatters, auth, theme
│   │   └── pages/           # All 16+ screens (Dashboard, POS, 360°, Reports...)
│   └── e2e/dsms.spec.ts
├── docs/
│   ├── ERD.md               # Mermaid ER diagram
│   ├── BUSINESS_RULES.md    # Business rules viva guide
│   └── API.md               # REST endpoint & RBAC reference
└── docker-compose.yml
```

## Currency & Date Conventions
- Currency: **PKR** formatted as `Rs 12,500`
- Dates: `DD-MMM-YYYY` (e.g., `21-Dec-2026`)
- Tabular numbers right-aligned in all financial tables
- Status badges: Green (`PAID`, `DELIVERED`, `OK`, `ACTIVE`), Amber (`PARTIAL`, `LOW`, `PENDING`, `PAUSED`), Red (`UNPAID`, `MISSED`, `OUT`, `CANCELLED`)
