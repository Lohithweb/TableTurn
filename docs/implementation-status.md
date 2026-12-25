# TableTurn — Week 2 Task 3 Implementation Status

## Summary

| Area | Status | Notes |
| --- | --- | --- |
| Database Schema (`database/schema.sql`) | Completed | All 10 required tables + `dish_base_preparations` junction, composite FKs, checks, indexes |
| Seed Data (`database/seed.sql`) | Completed | Idempotent sample data for company, 2 outlets, 2 kitchens, 3 staff, 3 brands, 9 dishes, 5 base preps, 18 availability rows, 2 sample orders, 4 order items |
| Approved Order Sources | Completed | `COUNTER`, `CAPTAIN`, `TABLE_QR`, `ORDER_DESK` (sourced from `frontend/src/types/order.ts`) |
| Backend DB Layer (`backend/src/db.ts`) | Completed | Embedded SQLite via `sql.js`, `PRAGMA foreign_keys = ON`, automatic schema + idempotent seed boot, transactional wrapper |
| Backend APIs (`backend/src/app.ts`) | Completed | Kitchens, kitchen-available dishes, dish details/prices, order creation (transactional, server-priced), add items, get order(s) |
| Frontend Integration (`frontend/src/*`) | Completed | Replaced mock browser adapter with live HTTP API client; no hardcoded dish IDs, prices, kitchens, or brands |
| Documentation (`docs/*`) | Completed | `database-schema.md`, `database-relationships.md`, `sample-test-data.md`, `implementation-status.md` |
| Automated Testing | Completed | 25/25 backend & DB integration tests passed; frontend `tsc --noEmit && vite build` passed |

## Backend API Endpoints

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/` | Existing backend welcome check |
| `GET` | `/health` | Existing health check (verifies DB responsiveness) |
| `GET` | `/api/order-sources` | Lists the four approved order source values |
| `GET` | `/api/kitchens` | Lists active kitchens with outlet and company context |
| `GET` | `/api/kitchens/:kitchenId/dishes` | Returns **only available dishes** for the given kitchen (`?includeUnavailable=true` available for QA) |
| `GET` | `/api/dishes/:dishId` | Returns dish details, server-side price, brand, shared base preps, and kitchen availability (`?kitchenId=` optional filter) |
| `POST` | `/api/orders` | Creates an order with multiple items in a single transaction; ignores all client prices/totals |
| `POST` | `/api/orders/:orderId/items` | Adds one or more items to an existing order in a transaction and recalculates `order_total` |
| `GET` | `/api/orders` | Lists recent orders (optional `?kitchenId=` and `?source=` filters) |
| `GET` | `/api/orders/:orderId` | Fetches an order with all associated items and server-applied pricing |

## Verified Test Results

- **Database SQL validation (Python `sqlite3` 3.50.4):** Passed migration, idempotent double-seed, all 11 tables, kitchen-wise availability divergence, and negative `CHECK` / `FOREIGN KEY` / `UNIQUE` constraint checks.
- **Backend build (`npm --prefix backend run build`):** Passed with TypeScript 7 strict mode.
- **Backend & DB integration suite (`npm --prefix backend test`):** **25 / 25 tests passed**, covering:
  - Migration + persistent idempotent seed across restarts
  - DB constraints (`order_source` CHECK, composite company-kitchen FK, dish FK, `item_subtotal = quantity * unit_price` CHECK)
  - Shared base preparation reuse (`base-makhani-gravy` across `dish-001` & `dish-002`)
  - Kitchen-wise dish availability (`dish-006` excluded from `HSR`, included in `WHITEFIELD`; `dish-003` included in `HSR`, excluded from `WHITEFIELD`)
  - Order creation & retrieval across all 4 sources (`COUNTER`, `CAPTAIN`, `TABLE_QR`, `ORDER_DESK`) with client price tampering ignored (`62000` paise)
  - Multi-item addition via `POST /api/orders/:orderId/items` recalculating total (`69000` paise)
  - Transaction rollback when any item fails validation or kitchen availability
  - Rejection of invalid dish ID (`400`), unavailable dish (`409`), invalid quantities (`0`, `-2`, `1.5`, `100`, `"2"`, `null`), invalid order source (`400`), empty items (`400`), duplicate dish (`400`), unknown order (`404`)
- **Frontend build (`npm --prefix frontend run build`):** `tsc --noEmit && vite build` passed with zero errors.

## Legacy / Untouched Preview Files

- `frontend/src/mocks/menuData.ts` and `frontend/scripts/mock-check.cjs` remain from the original `frontend/week2-order-creation` preview commit and are no longer imported by the running frontend app.

## Pending / Open Requirements (`OPEN / PENDING`)

1. **Authentication & Authorization:** `staff_users.password_hash` is intentionally nullable; login/JWT/cookie session design and RBAC middleware are not yet approved. Once approved, `kitchenId` and `companyId` should come from the authenticated staff session rather than the request body.
2. **Finalized Staff Role Enum:** `staff_users.role` enforces non-empty text only because the team's final role enum is pending approval.
3. **Order Status Lifecycle & Transitions:** Orders default to `'CREATED'`. Full status enum (e.g., accepted, preparing, ready, completed, cancelled) and illegal-transition rejection rules are pending team sign-off.
4. **Production Database Engine (PostgreSQL + Prisma):** `database/schema.sql` and `database/seed.sql` are written to be PostgreSQL 14+ compatible. Local development currently uses embedded SQLite (`sql.js`) because no PostgreSQL instance/Docker environment is present in this workspace.
5. **Client-Approved Production Menu & Prices:** Seeded dishes, SKUs, company/outlet names, and prices are synthetic test fixtures derived from `frontend/src/mocks/menuData.ts` and require client confirmation before production launch.
6. **Backend Deployment Environment & CORS Origin:** Production `CORS_ORIGIN`, `DATABASE_URL` / `DB_PATH`, and `VITE_API_BASE_URL` must be confirmed during deployment setup.
7. **Branch Merge / PR Review:** Changes are developed on branch `week2/task3-database-integration` (which incorporates `origin/frontend/week2-order-creation`) so teammates' `main` and preview branches are not overwritten without review.
