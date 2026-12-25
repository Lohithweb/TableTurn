-- =============================================================================
-- TableTurn — Week 2 Task 3 Database Schema
-- Dialect: Standard SQL compatible with PostgreSQL 14+ and SQLite 3.35+
-- Money Convention: Integer minor units (INR paise). Example: 22000 = INR 220.00
--
-- Core Entities (10):
--   1. companies
--   2. outlets
--   3. kitchens
--   4. staff_users
--   5. brands
--   6. menu_dishes
--   7. shared_base_preparations
--   8. kitchen_dish_availability
--   9. orders
--  10. order_items
--
-- Supporting Junction Table:
--   - dish_base_preparations (reusable M:N link between menu_dishes and
--     shared_base_preparations)
--
-- Approved Order Sources (from frontend/src/types/order.ts):
--   'COUNTER', 'CAPTAIN', 'TABLE_QR', 'ORDER_DESK'
--   (Source classification only; no dine-in workflow.)
-- =============================================================================

-- 1. Companies
CREATE TABLE IF NOT EXISTS companies (
  id          TEXT      PRIMARY KEY,
  name        TEXT      NOT NULL CHECK (LENGTH(TRIM(name)) > 0),
  slug        TEXT      NOT NULL UNIQUE CHECK (LENGTH(TRIM(slug)) > 0),
  is_active   BOOLEAN   NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 2. Outlets (1 company -> many outlets)
CREATE TABLE IF NOT EXISTS outlets (
  id          TEXT      PRIMARY KEY,
  company_id  TEXT      NOT NULL,
  code        TEXT      NOT NULL CHECK (LENGTH(TRIM(code)) > 0),
  name        TEXT      NOT NULL CHECK (LENGTH(TRIM(name)) > 0),
  address     TEXT,
  is_active   BOOLEAN   NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (company_id) REFERENCES companies (id) ON DELETE RESTRICT,
  UNIQUE (company_id, code),
  UNIQUE (id, company_id)
);

-- 3. Kitchens (1 outlet -> many kitchens)
CREATE TABLE IF NOT EXISTS kitchens (
  id          TEXT      PRIMARY KEY,
  company_id  TEXT      NOT NULL,
  outlet_id   TEXT      NOT NULL,
  code        TEXT      NOT NULL CHECK (LENGTH(TRIM(code)) > 0),
  name        TEXT      NOT NULL CHECK (LENGTH(TRIM(name)) > 0),
  is_active   BOOLEAN   NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (company_id) REFERENCES companies (id) ON DELETE RESTRICT,
  FOREIGN KEY (outlet_id, company_id) REFERENCES outlets (id, company_id) ON DELETE RESTRICT,
  UNIQUE (outlet_id, code),
  UNIQUE (id, company_id)
);

-- 4. Staff and Users
-- Note: Authentication mechanism and finalized role enum are OPEN / PENDING.
-- password_hash is intentionally nullable until auth design is approved.
CREATE TABLE IF NOT EXISTS staff_users (
  id            TEXT      PRIMARY KEY,
  company_id    TEXT      NOT NULL,
  kitchen_id    TEXT,
  full_name     TEXT      NOT NULL CHECK (LENGTH(TRIM(full_name)) > 0),
  email         TEXT      NOT NULL UNIQUE CHECK (LENGTH(TRIM(email)) > 0),
  role          TEXT      NOT NULL CHECK (LENGTH(TRIM(role)) > 0),
  password_hash TEXT,
  is_active     BOOLEAN   NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (company_id) REFERENCES companies (id) ON DELETE RESTRICT,
  FOREIGN KEY (kitchen_id, company_id) REFERENCES kitchens (id, company_id) ON DELETE RESTRICT
);

-- 5. Brands (1 company -> many brands)
CREATE TABLE IF NOT EXISTS brands (
  id          TEXT      PRIMARY KEY,
  company_id  TEXT      NOT NULL,
  code        TEXT      NOT NULL CHECK (LENGTH(TRIM(code)) > 0),
  name        TEXT      NOT NULL CHECK (LENGTH(TRIM(name)) > 0),
  is_active   BOOLEAN   NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (company_id) REFERENCES companies (id) ON DELETE RESTRICT,
  UNIQUE (company_id, code),
  UNIQUE (company_id, name),
  UNIQUE (id, company_id)
);

-- 6. Menu Dishes (server-authoritative unit_price stored in INR paise)
CREATE TABLE IF NOT EXISTS menu_dishes (
  id            TEXT      PRIMARY KEY,
  company_id    TEXT      NOT NULL,
  brand_id      TEXT      NOT NULL,
  sku           TEXT,
  name          TEXT      NOT NULL CHECK (LENGTH(TRIM(name)) > 0),
  description   TEXT,
  unit_price    INTEGER   NOT NULL CHECK (unit_price >= 0),
  currency_code TEXT      NOT NULL DEFAULT 'INR' CHECK (currency_code = 'INR'),
  is_active     BOOLEAN   NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (company_id) REFERENCES companies (id) ON DELETE RESTRICT,
  FOREIGN KEY (brand_id, company_id) REFERENCES brands (id, company_id) ON DELETE RESTRICT,
  UNIQUE (company_id, brand_id, name),
  UNIQUE (id, company_id)
);

-- 7. Shared Base Preparations (reusable across multiple dishes/brands)
CREATE TABLE IF NOT EXISTS shared_base_preparations (
  id          TEXT      PRIMARY KEY,
  company_id  TEXT      NOT NULL,
  code        TEXT      NOT NULL CHECK (LENGTH(TRIM(code)) > 0),
  name        TEXT      NOT NULL CHECK (LENGTH(TRIM(name)) > 0),
  unit        TEXT      NOT NULL CHECK (LENGTH(TRIM(unit)) > 0),
  notes       TEXT,
  is_active   BOOLEAN   NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (company_id) REFERENCES companies (id) ON DELETE RESTRICT,
  UNIQUE (company_id, code),
  UNIQUE (id, company_id)
);

-- Supporting junction: Menu Dishes <-> Shared Base Preparations (M:N reuse)
CREATE TABLE IF NOT EXISTS dish_base_preparations (
  dish_id              TEXT      NOT NULL,
  base_preparation_id  TEXT      NOT NULL,
  company_id           TEXT      NOT NULL,
  portion_notes        TEXT,
  created_at           TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (dish_id, base_preparation_id),
  FOREIGN KEY (dish_id, company_id) REFERENCES menu_dishes (id, company_id) ON DELETE CASCADE,
  FOREIGN KEY (base_preparation_id, company_id) REFERENCES shared_base_preparations (id, company_id) ON DELETE RESTRICT
);

-- 8. Kitchen-wise Dish Availability
-- Independent availability per (kitchen_id, dish_id).
CREATE TABLE IF NOT EXISTS kitchen_dish_availability (
  id                  TEXT      PRIMARY KEY,
  company_id          TEXT      NOT NULL,
  kitchen_id          TEXT      NOT NULL,
  dish_id             TEXT      NOT NULL,
  is_available        BOOLEAN   NOT NULL DEFAULT TRUE,
  unavailable_reason  TEXT,
  created_at          TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at          TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (kitchen_id, company_id) REFERENCES kitchens (id, company_id) ON DELETE CASCADE,
  FOREIGN KEY (dish_id, company_id) REFERENCES menu_dishes (id, company_id) ON DELETE CASCADE,
  UNIQUE (kitchen_id, dish_id)
);

-- 9. Orders
-- Four approved order sources: COUNTER, CAPTAIN, TABLE_QR, ORDER_DESK
-- Note: Full order_status lifecycle and illegal transitions are OPEN / PENDING.
CREATE TABLE IF NOT EXISTS orders (
  id            TEXT      PRIMARY KEY,
  company_id    TEXT      NOT NULL,
  kitchen_id    TEXT      NOT NULL,
  order_source  TEXT      NOT NULL CHECK (order_source IN ('COUNTER', 'CAPTAIN', 'TABLE_QR', 'ORDER_DESK')),
  order_status  TEXT      NOT NULL DEFAULT 'CREATED' CHECK (LENGTH(TRIM(order_status)) > 0),
  order_total   INTEGER   NOT NULL DEFAULT 0 CHECK (order_total >= 0),
  created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (company_id) REFERENCES companies (id) ON DELETE RESTRICT,
  FOREIGN KEY (kitchen_id, company_id) REFERENCES kitchens (id, company_id) ON DELETE RESTRICT
);

-- 10. Order Items
-- unit_price is always applied server-side from menu_dishes.unit_price.
-- item_subtotal is enforced to equal quantity * unit_price.
CREATE TABLE IF NOT EXISTS order_items (
  id             TEXT      PRIMARY KEY,
  order_id       TEXT      NOT NULL,
  dish_id        TEXT      NOT NULL,
  quantity       INTEGER   NOT NULL CHECK (quantity > 0 AND quantity <= 99),
  unit_price     INTEGER   NOT NULL CHECK (unit_price >= 0),
  item_subtotal  INTEGER   NOT NULL CHECK (item_subtotal = quantity * unit_price),
  created_at     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (order_id) REFERENCES orders (id) ON DELETE CASCADE,
  FOREIGN KEY (dish_id) REFERENCES menu_dishes (id) ON DELETE RESTRICT,
  UNIQUE (order_id, dish_id)
);

-- =============================================================================
-- Indexes for common lookup and join paths
-- =============================================================================
CREATE INDEX IF NOT EXISTS idx_outlets_company_id
  ON outlets (company_id);

CREATE INDEX IF NOT EXISTS idx_kitchens_company_id
  ON kitchens (company_id);

CREATE INDEX IF NOT EXISTS idx_kitchens_outlet_id
  ON kitchens (outlet_id);

CREATE INDEX IF NOT EXISTS idx_staff_users_company_id
  ON staff_users (company_id);

CREATE INDEX IF NOT EXISTS idx_staff_users_kitchen_id
  ON staff_users (kitchen_id);

CREATE INDEX IF NOT EXISTS idx_brands_company_id
  ON brands (company_id);

CREATE INDEX IF NOT EXISTS idx_menu_dishes_company_id
  ON menu_dishes (company_id);

CREATE INDEX IF NOT EXISTS idx_menu_dishes_brand_id
  ON menu_dishes (brand_id);

CREATE INDEX IF NOT EXISTS idx_shared_base_preparations_company_id
  ON shared_base_preparations (company_id);

CREATE INDEX IF NOT EXISTS idx_dish_base_preparations_base_id
  ON dish_base_preparations (base_preparation_id);

CREATE INDEX IF NOT EXISTS idx_kda_kitchen_available
  ON kitchen_dish_availability (kitchen_id, is_available);

CREATE INDEX IF NOT EXISTS idx_kda_dish_id
  ON kitchen_dish_availability (dish_id);

CREATE INDEX IF NOT EXISTS idx_orders_company_id
  ON orders (company_id);

CREATE INDEX IF NOT EXISTS idx_orders_kitchen_id
  ON orders (kitchen_id);

CREATE INDEX IF NOT EXISTS idx_orders_source
  ON orders (order_source);

CREATE INDEX IF NOT EXISTS idx_orders_status
  ON orders (order_status);

CREATE INDEX IF NOT EXISTS idx_orders_created_at
  ON orders (created_at);

CREATE INDEX IF NOT EXISTS idx_order_items_order_id
  ON order_items (order_id);

CREATE INDEX IF NOT EXISTS idx_order_items_dish_id
  ON order_items (dish_id);
