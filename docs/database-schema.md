# TableTurn — Database Schema (Week 2 Task 3)

- **Schema file:** `database/schema.sql`
- **Seed file:** `database/seed.sql`
- **SQL Dialect:** Standard SQL compatible with PostgreSQL 14+ and SQLite 3.35+
- **Local Runtime Engine:** Embedded SQLite via `sql.js` (zero-config, persisted to `backend/data/tableturn.sqlite`, with `PRAGMA foreign_keys = ON`)
- **Monetary Unit Convention:** Integer minor units (**INR paise**), matching `frontend/src/types/order.ts`. Example: `22000` = `₹220.00`.

## Approved Order Sources

Derived directly from `frontend/src/types/order.ts` (`ORDER_SOURCES` on branch `origin/frontend/week2-order-creation`):

| Stored Value | UI Label | Notes |
| --- | --- | --- |
| `COUNTER` | Counter | Source classification only |
| `CAPTAIN` | Captain | Source classification only |
| `TABLE_QR` | Table QR | Source classification only (no dine-in workflow) |
| `ORDER_DESK` | Order desk | Source classification only |

Enforced in SQL via `CHECK (order_source IN ('COUNTER', 'CAPTAIN', 'TABLE_QR', 'ORDER_DESK'))`.

## Table Definitions

### 1. `companies`
| Column | Type | Constraints | Description |
| --- | --- | --- | --- |
| `id` | `TEXT` | `PRIMARY KEY` | Unique company identifier |
| `name` | `TEXT` | `NOT NULL`, non-empty check | Legal/display name |
| `slug` | `TEXT` | `NOT NULL UNIQUE`, non-empty check | URL-safe identifier |
| `is_active` | `BOOLEAN` | `NOT NULL DEFAULT TRUE` | Active flag |
| `created_at` | `TIMESTAMP` | `NOT NULL DEFAULT CURRENT_TIMESTAMP` | Creation timestamp |
| `updated_at` | `TIMESTAMP` | `NOT NULL DEFAULT CURRENT_TIMESTAMP` | Last update timestamp |

### 2. `outlets`
| Column | Type | Constraints | Description |
| --- | --- | --- | --- |
| `id` | `TEXT` | `PRIMARY KEY` | Unique outlet identifier |
| `company_id` | `TEXT` | `NOT NULL`, `FK -> companies(id)` | Owning company |
| `code` | `TEXT` | `NOT NULL`, `UNIQUE (company_id, code)` | Outlet code |
| `name` | `TEXT` | `NOT NULL`, non-empty check | Outlet display name |
| `address` | `TEXT` | Nullable | Physical address |
| `is_active` | `BOOLEAN` | `NOT NULL DEFAULT TRUE` | Active flag |
| `created_at` | `TIMESTAMP` | `NOT NULL DEFAULT CURRENT_TIMESTAMP` | Creation timestamp |
| `updated_at` | `TIMESTAMP` | `NOT NULL DEFAULT CURRENT_TIMESTAMP` | Last update timestamp |

Additional constraint: `UNIQUE (id, company_id)` to support composite FK enforcement from `kitchens`.

### 3. `kitchens`
| Column | Type | Constraints | Description |
| --- | --- | --- | --- |
| `id` | `TEXT` | `PRIMARY KEY` | Unique kitchen identifier |
| `company_id` | `TEXT` | `NOT NULL`, `FK -> companies(id)` | Owning company |
| `outlet_id` | `TEXT` | `NOT NULL`, composite `FK (outlet_id, company_id) -> outlets(id, company_id)` | Owning outlet (same company enforced) |
| `code` | `TEXT` | `NOT NULL`, `UNIQUE (outlet_id, code)` | Kitchen code |
| `name` | `TEXT` | `NOT NULL`, non-empty check | Kitchen display name |
| `is_active` | `BOOLEAN` | `NOT NULL DEFAULT TRUE` | Active flag |
| `created_at` | `TIMESTAMP` | `NOT NULL DEFAULT CURRENT_TIMESTAMP` | Creation timestamp |
| `updated_at` | `TIMESTAMP` | `NOT NULL DEFAULT CURRENT_TIMESTAMP` | Last update timestamp |

Additional constraint: `UNIQUE (id, company_id)` for composite FK integrity in child tables.

### 4. `staff_users`
| Column | Type | Constraints | Description |
| --- | --- | --- | --- |
| `id` | `TEXT` | `PRIMARY KEY` | Unique staff user identifier |
| `company_id` | `TEXT` | `NOT NULL`, `FK -> companies(id)` | Owning company |
| `kitchen_id` | `TEXT` | Nullable, composite `FK (kitchen_id, company_id) -> kitchens(id, company_id)` | Assigned kitchen (optional) |
| `full_name` | `TEXT` | `NOT NULL`, non-empty check | Staff display name |
| `email` | `TEXT` | `NOT NULL UNIQUE`, non-empty check | Staff email |
| `role` | `TEXT` | `NOT NULL`, non-empty check | Role label (**enum is OPEN / PENDING**) |
| `password_hash` | `TEXT` | Nullable | Reserved until authentication design is approved |
| `is_active` | `BOOLEAN` | `NOT NULL DEFAULT TRUE` | Active flag |
| `created_at` | `TIMESTAMP` | `NOT NULL DEFAULT CURRENT_TIMESTAMP` | Creation timestamp |
| `updated_at` | `TIMESTAMP` | `NOT NULL DEFAULT CURRENT_TIMESTAMP` | Last update timestamp |

### 5. `brands`
| Column | Type | Constraints | Description |
| --- | --- | --- | --- |
| `id` | `TEXT` | `PRIMARY KEY` | Unique brand identifier |
| `company_id` | `TEXT` | `NOT NULL`, `FK -> companies(id)` | Owning company |
| `code` | `TEXT` | `NOT NULL`, `UNIQUE (company_id, code)` | Brand code |
| `name` | `TEXT` | `NOT NULL`, `UNIQUE (company_id, name)` | Brand display name |
| `is_active` | `BOOLEAN` | `NOT NULL DEFAULT TRUE` | Active flag |
| `created_at` | `TIMESTAMP` | `NOT NULL DEFAULT CURRENT_TIMESTAMP` | Creation timestamp |
| `updated_at` | `TIMESTAMP` | `NOT NULL DEFAULT CURRENT_TIMESTAMP` | Last update timestamp |

Additional constraint: `UNIQUE (id, company_id)`.

### 6. `menu_dishes`
| Column | Type | Constraints | Description |
| --- | --- | --- | --- |
| `id` | `TEXT` | `PRIMARY KEY` | Unique dish identifier |
| `company_id` | `TEXT` | `NOT NULL`, `FK -> companies(id)` | Owning company |
| `brand_id` | `TEXT` | `NOT NULL`, composite `FK (brand_id, company_id) -> brands(id, company_id)` | Owning brand |
| `sku` | `TEXT` | Nullable | Optional SKU code |
| `name` | `TEXT` | `NOT NULL`, `UNIQUE (company_id, brand_id, name)` | Dish display name |
| `description` | `TEXT` | Nullable | Optional dish description |
| `unit_price` | `INTEGER` | `NOT NULL`, `CHECK (unit_price >= 0)` | Authoritative server-side price in INR paise |
| `currency_code` | `TEXT` | `NOT NULL DEFAULT 'INR'`, `CHECK (currency_code = 'INR')` | Currency code |
| `is_active` | `BOOLEAN` | `NOT NULL DEFAULT TRUE` | Active flag |
| `created_at` | `TIMESTAMP` | `NOT NULL DEFAULT CURRENT_TIMESTAMP` | Creation timestamp |
| `updated_at` | `TIMESTAMP` | `NOT NULL DEFAULT CURRENT_TIMESTAMP` | Last update timestamp |

Additional constraint: `UNIQUE (id, company_id)`.

### 7. `shared_base_preparations`
| Column | Type | Constraints | Description |
| --- | --- | --- | --- |
| `id` | `TEXT` | `PRIMARY KEY` | Unique base preparation ID |
| `company_id` | `TEXT` | `NOT NULL`, `FK -> companies(id)` | Owning company |
| `code` | `TEXT` | `NOT NULL`, `UNIQUE (company_id, code)` | Base preparation code |
| `name` | `TEXT` | `NOT NULL`, non-empty check | Display name |
| `unit` | `TEXT` | `NOT NULL`, non-empty check | Measurement unit (e.g., `ml`, `g`, `piece`) |
| `notes` | `TEXT` | Nullable | Usage notes |
| `is_active` | `BOOLEAN` | `NOT NULL DEFAULT TRUE` | Active flag |
| `created_at` | `TIMESTAMP` | `NOT NULL DEFAULT CURRENT_TIMESTAMP` | Creation timestamp |
| `updated_at` | `TIMESTAMP` | `NOT NULL DEFAULT CURRENT_TIMESTAMP` | Last update timestamp |

Additional constraint: `UNIQUE (id, company_id)`.

### Supporting Junction: `dish_base_preparations`
Reusable many-to-many link between `menu_dishes` and `shared_base_preparations`.

| Column | Type | Constraints | Description |
| --- | --- | --- | --- |
| `dish_id` | `TEXT` | `PK`, composite `FK (dish_id, company_id) -> menu_dishes(id, company_id)` | Dish ID |
| `base_preparation_id` | `TEXT` | `PK`, composite `FK (base_preparation_id, company_id) -> shared_base_preparations(id, company_id)` | Base preparation ID |
| `company_id` | `TEXT` | `NOT NULL` | Enforces same-company reuse |
| `portion_notes` | `TEXT` | Nullable | Optional portion note |
| `created_at` | `TIMESTAMP` | `NOT NULL DEFAULT CURRENT_TIMESTAMP` | Creation timestamp |

### 8. `kitchen_dish_availability`
Independent availability of each dish inside each kitchen.

| Column | Type | Constraints | Description |
| --- | --- | --- | --- |
| `id` | `TEXT` | `PRIMARY KEY` | Unique row identifier |
| `company_id` | `TEXT` | `NOT NULL` | Owning company |
| `kitchen_id` | `TEXT` | `NOT NULL`, composite `FK (kitchen_id, company_id) -> kitchens(id, company_id)` | Target kitchen |
| `dish_id` | `TEXT` | `NOT NULL`, composite `FK (dish_id, company_id) -> menu_dishes(id, company_id)` | Target dish |
| `is_available` | `BOOLEAN` | `NOT NULL DEFAULT TRUE` | Availability flag for this kitchen only |
| `unavailable_reason` | `TEXT` | Nullable | Optional reason when unavailable |
| `created_at` | `TIMESTAMP` | `NOT NULL DEFAULT CURRENT_TIMESTAMP` | Creation timestamp |
| `updated_at` | `TIMESTAMP` | `NOT NULL DEFAULT CURRENT_TIMESTAMP` | Last update timestamp |

Additional constraint: `UNIQUE (kitchen_id, dish_id)`.

### 9. `orders`
| Column | Type | Constraints | Description |
| --- | --- | --- | --- |
| `id` | `TEXT` | `PRIMARY KEY` | Unique order identifier |
| `company_id` | `TEXT` | `NOT NULL`, `FK -> companies(id)` | Owning company (derived server-side from kitchen) |
| `kitchen_id` | `TEXT` | `NOT NULL`, composite `FK (kitchen_id, company_id) -> kitchens(id, company_id)` | Kitchen fulfilling order |
| `order_source` | `TEXT` | `NOT NULL`, `CHECK (order_source IN ('COUNTER', 'CAPTAIN', 'TABLE_QR', 'ORDER_DESK'))` | One of the four approved order sources |
| `order_status` | `TEXT` | `NOT NULL DEFAULT 'CREATED'`, non-empty check | Initial status `'CREATED'` (full lifecycle **OPEN / PENDING**) |
| `order_total` | `INTEGER` | `NOT NULL DEFAULT 0`, `CHECK (order_total >= 0)` | Server-calculated sum of `order_items.item_subtotal` (INR paise) |
| `created_at` | `TIMESTAMP` | `NOT NULL DEFAULT CURRENT_TIMESTAMP` | Creation timestamp |
| `updated_at` | `TIMESTAMP` | `NOT NULL DEFAULT CURRENT_TIMESTAMP` | Last update timestamp |

### 10. `order_items`
| Column | Type | Constraints | Description |
| --- | --- | --- | --- |
| `id` | `TEXT` | `PRIMARY KEY` | Unique order item identifier |
| `order_id` | `TEXT` | `NOT NULL`, `FK -> orders(id) ON DELETE CASCADE` | Parent order |
| `dish_id` | `TEXT` | `NOT NULL`, `FK -> menu_dishes(id) ON DELETE RESTRICT` | Ordered dish |
| `quantity` | `INTEGER` | `NOT NULL`, `CHECK (quantity > 0 AND quantity <= 99)` | Valid integer quantity |
| `unit_price` | `INTEGER` | `NOT NULL`, `CHECK (unit_price >= 0)` | Server-applied snapshot from `menu_dishes.unit_price` (paise) |
| `item_subtotal` | `INTEGER` | `NOT NULL`, `CHECK (item_subtotal = quantity * unit_price)` | Guaranteed `quantity * unit_price` (paise) |
| `created_at` | `TIMESTAMP` | `NOT NULL DEFAULT CURRENT_TIMESTAMP` | Creation timestamp |
| `updated_at` | `TIMESTAMP` | `NOT NULL DEFAULT CURRENT_TIMESTAMP` | Last update timestamp |

Additional constraint: `UNIQUE (order_id, dish_id)`.

## Indexes

All lookup and foreign-key join columns are indexed in `database/schema.sql`:
- `idx_outlets_company_id`
- `idx_kitchens_company_id`, `idx_kitchens_outlet_id`
- `idx_staff_users_company_id`, `idx_staff_users_kitchen_id`
- `idx_brands_company_id`
- `idx_menu_dishes_company_id`, `idx_menu_dishes_brand_id`
- `idx_shared_base_preparations_company_id`
- `idx_dish_base_preparations_base_id`
- `idx_kda_kitchen_available`, `idx_kda_dish_id`
- `idx_orders_company_id`, `idx_orders_kitchen_id`, `idx_orders_source`, `idx_orders_status`, `idx_orders_created_at`
- `idx_order_items_order_id`, `idx_order_items_dish_id`
