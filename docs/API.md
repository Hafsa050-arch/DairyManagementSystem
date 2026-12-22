# DSMS REST API Reference

Base URL: `/api`
Error format: `{ "error": { "code": "...", "message": "...", "details": null | [...] } }`
Authentication: `httpOnly` cookie `dsms_token` OR `Authorization: Bearer <token>`.

## Auth
- `POST /api/auth/login` — Public (rate limited)
- `POST /api/auth/logout` — Public
- `GET /api/auth/me` — Authenticated

## Role Matrix
| Endpoint Group | ADMIN | MANAGER | CASHIER | DELIVERY |
|---------------|:-----:|:-------:|:-------:|:--------:|
| `/api/users` | CRUD | — | — | — |
| `/api/riders` | GET | GET | — | — |
| `/api/categories` | CRUD | CRUD | GET | — |
| `/api/products` | CRUD | CRUD | GET | — |
| `/api/products/:id/price-history` | GET | GET | — | — |
| `/api/suppliers` | CRUD | CRUD | — | — |
| `/api/purchases` | GET/POST | GET/POST | — | — |
| `/api/inventory` & `/low-stock` | GET | GET | GET | — |
| `/api/inventory/adjust` & `/movements` | POST/GET | POST/GET | — | — |
| `/api/customers` | CRUD | CRUD | GET/POST | — |
| `/api/customers/:id/summary` | GET | GET | GET | — |
| `/api/plans` | CRUD | CRUD | GET | — |
| `/api/subscriptions` | CRUD | CRUD | — | — |
| `/api/deliveries/generate`, `GET /deliveries`, `/performance` | Yes | Yes | — | — |
| `GET /api/deliveries/mine` | Yes | Yes | — | Yes (own only) |
| `PATCH /api/deliveries/:id` | Yes | Yes | — | Own only |
| `/api/sales` (GET/POST) | Yes | Yes | Yes | — |
| `POST /api/bills/generate`, `DELETE /api/bills/:id` | Yes | Yes | — | — |
| `GET /api/bills`, `/:id`, `/outstanding` | Yes | Yes | Yes | — |
| `/api/payments` (GET/POST) | Yes | Yes | Yes | — |
| `/api/expenses` (CRUD) | Yes | Yes | — | — |
| `/api/dashboard` | Yes | Yes | — | — |
| `/api/reports/*` (`?format=csv`) | Yes | Yes | — | — |
| `/api/audit-logs` | Yes | — | — | — |

## Reports Endpoints (all support `?format=csv`)
1. `GET /api/reports/today-sales?date=YYYY-MM-DD`
2. `GET /api/reports/product-sales?from=YYYY-MM-DD&to=YYYY-MM-DD`
3. `GET /api/reports/monthly-revenue?months=6`
4. `GET /api/reports/suppliers`
5. `GET /api/reports/inventory`
6. `GET /api/reports/pending-payments`
7. `GET /api/reports/customer-purchases?from=YYYY-MM-DD&to=YYYY-MM-DD`
8. `GET /api/reports/customer-performance?month=YYYY-MM`
9. `GET /api/reports/delivery-tracking?from=YYYY-MM-DD&to=YYYY-MM-DD`
10. `GET /api/reports/profit-loss?from=YYYY-MM-DD&to=YYYY-MM-DD`
