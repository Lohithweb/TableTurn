-- =============================================================================
-- TableTurn — Week 2 Task 3 Sample / Seed Data
-- Idempotent inserts (safe to run multiple times).
--
-- IMPORTANT: These records are synthetic test fixtures aligned with the
-- Week 2 Task 3 frontend preview (frontend/src/mocks/menuData.ts).
-- They are NOT approved production SKUs, client prices, or live credentials.
-- Monetary values are stored in integer INR paise (e.g., 22000 = INR 220.00).
-- =============================================================================

-- 1. Companies
INSERT INTO companies (id, name, slug, is_active)
VALUES ('comp-tableturn', 'TableTurn Hospitality', 'tableturn', TRUE)
ON CONFLICT (id) DO NOTHING;

-- 2. Outlets
INSERT INTO outlets (id, company_id, code, name, address, is_active)
VALUES
  ('outlet-hsr',        'comp-tableturn', 'HSR',        'HSR Layout Outlet', 'HSR Layout, Bengaluru', TRUE),
  ('outlet-whitefield', 'comp-tableturn', 'WHITEFIELD', 'Whitefield Outlet', 'Whitefield, Bengaluru', TRUE)
ON CONFLICT (id) DO NOTHING;

-- 3. Kitchens (IDs match frontend/src/types/order.ts KitchenId values)
INSERT INTO kitchens (id, company_id, outlet_id, code, name, is_active)
VALUES
  ('HSR',        'comp-tableturn', 'outlet-hsr',        'HSR',        'HSR Layout', TRUE),
  ('WHITEFIELD', 'comp-tableturn', 'outlet-whitefield', 'WHITEFIELD', 'Whitefield', TRUE)
ON CONFLICT (id) DO NOTHING;

-- 4. Staff Users (non-secret test fixtures; password_hash left NULL until auth is approved)
INSERT INTO staff_users (id, company_id, kitchen_id, full_name, email, role, password_hash, is_active)
VALUES
  ('staff-001', 'comp-tableturn', 'HSR',        'Aniket Radadiya',      'manager.hsr@tableturn.local',  'MANAGER', NULL, TRUE),
  ('staff-002', 'comp-tableturn', 'HSR',        'HSR Order Desk Staff', 'desk.hsr@tableturn.local',     'CASHIER', NULL, TRUE),
  ('staff-003', 'comp-tableturn', 'WHITEFIELD', 'Whitefield Captain',   'captain.wf@tableturn.local',   'CAPTAIN', NULL, TRUE)
ON CONFLICT (id) DO NOTHING;

-- 5. Brands (matches frontend/src/types/order.ts Brand values)
INSERT INTO brands (id, company_id, code, name, is_active)
VALUES
  ('brand-bowlful',    'comp-tableturn', 'BOWLFUL',    'Bowlful',    TRUE),
  ('brand-wrapstreet', 'comp-tableturn', 'WRAPSTREET', 'WrapStreet', TRUE),
  ('brand-desi-dabba', 'comp-tableturn', 'DESI_DABBA', 'Desi Dabba', TRUE)
ON CONFLICT (id) DO NOTHING;

-- 6. Menu Dishes (9 sample dishes aligned with frontend preview; unit_price in paise)
INSERT INTO menu_dishes (id, company_id, brand_id, sku, name, description, unit_price, currency_code, is_active)
VALUES
  ('dish-001', 'comp-tableturn', 'brand-bowlful',    'BF-BC-BOWL',  'Butter chicken rice bowl', 'Rich makhani butter chicken served over steamed basmati rice.', 22000, 'INR', TRUE),
  ('dish-002', 'comp-tableturn', 'brand-bowlful',    'BF-PM-BOWL',  'Paneer makhani rice bowl', 'Soft paneer cubes in makhani gravy served over steamed rice.',  18000, 'INR', TRUE),
  ('dish-003', 'comp-tableturn', 'brand-bowlful',    'BF-GR-BOWL',  'Ghee rice chicken bowl',   'Aromatic ghee rice topped with homestyle chicken curry.',       21000, 'INR', TRUE),
  ('dish-004', 'comp-tableturn', 'brand-wrapstreet', 'WS-CHK-WRP',  'Chicken wrap',             'Grilled spiced chicken rolled in a warm wheat wrap.',           16000, 'INR', TRUE),
  ('dish-005', 'comp-tableturn', 'brand-wrapstreet', 'WS-PNR-WRP',  'Paneer tikka wrap',        'Char-grilled paneer tikka rolled with mint chutney.',           15000, 'INR', TRUE),
  ('dish-006', 'comp-tableturn', 'brand-wrapstreet', 'WS-MSH-WRP',  'Mushroom pepper wrap',     'Crushed black pepper mushroom sauté in a warm wheat wrap.',     14500, 'INR', TRUE),
  ('dish-007', 'comp-tableturn', 'brand-desi-dabba', 'DD-VM-THL',   'Veg mini thali',           'Daily dal tadka, seasonal veg sabzi, rice and roti.',           17000, 'INR', TRUE),
  ('dish-008', 'comp-tableturn', 'brand-desi-dabba', 'DD-VD-THL',   'Veg deluxe thali',         'Dal tadka, paneer curry, dry sabzi, rice and rotis.',           23000, 'INR', TRUE),
  ('dish-009', 'comp-tableturn', 'brand-desi-dabba', 'DD-CK-THL',   'Chicken thali',            'Chicken curry, dal tadka, rice and rotis.',                     25000, 'INR', TRUE)
ON CONFLICT (id) DO NOTHING;

-- 7. Shared Base Preparations (reusable prep items)
INSERT INTO shared_base_preparations (id, company_id, code, name, unit, notes, is_active)
VALUES
  ('base-makhani-gravy', 'comp-tableturn', 'MAKHANI_GRAVY', 'Makhani Gravy Base',      'ml',    'Batch tomato-butter-cashew gravy reused across bowls.', TRUE),
  ('base-steamed-rice',  'comp-tableturn', 'STEAMED_RICE',  'Steamed Basmati Rice',    'g',     'Shared across Bowlful bowls and Desi Dabba thalis.',    TRUE),
  ('base-ghee-rice',     'comp-tableturn', 'GHEE_RICE',     'Ghee Rice Base',          'g',     'Aromatic ghee-tempered basmati rice base.',             TRUE),
  ('base-tortilla-wrap', 'comp-tableturn', 'WRAP_SHEET',    'Whole Wheat Wrap Sheet',  'piece', 'Shared wrap base across WrapStreet dishes.',            TRUE),
  ('base-dal-tadka',     'comp-tableturn', 'DAL_TADKA',     'Dal Tadka Base',          'ml',    'Shared dal preparation across Desi Dabba thalis.',      TRUE)
ON CONFLICT (id) DO NOTHING;

-- Link Dishes to Shared Base Preparations (demonstrates reuse)
INSERT INTO dish_base_preparations (dish_id, base_preparation_id, company_id, portion_notes)
VALUES
  ('dish-001', 'base-makhani-gravy', 'comp-tableturn', '150 ml gravy per bowl'),
  ('dish-001', 'base-steamed-rice',  'comp-tableturn', '200 g cooked rice per bowl'),
  ('dish-002', 'base-makhani-gravy', 'comp-tableturn', '150 ml gravy per bowl'),
  ('dish-002', 'base-steamed-rice',  'comp-tableturn', '200 g cooked rice per bowl'),
  ('dish-003', 'base-ghee-rice',     'comp-tableturn', '220 g ghee rice per bowl'),
  ('dish-004', 'base-tortilla-wrap', 'comp-tableturn', '1 wrap sheet'),
  ('dish-005', 'base-tortilla-wrap', 'comp-tableturn', '1 wrap sheet'),
  ('dish-006', 'base-tortilla-wrap', 'comp-tableturn', '1 wrap sheet'),
  ('dish-007', 'base-dal-tadka',     'comp-tableturn', '120 ml dal tadka'),
  ('dish-007', 'base-steamed-rice',  'comp-tableturn', '150 g steamed rice'),
  ('dish-008', 'base-dal-tadka',     'comp-tableturn', '150 ml dal tadka'),
  ('dish-008', 'base-steamed-rice',  'comp-tableturn', '180 g steamed rice'),
  ('dish-009', 'base-dal-tadka',     'comp-tableturn', '120 ml dal tadka'),
  ('dish-009', 'base-steamed-rice',  'comp-tableturn', '180 g steamed rice')
ON CONFLICT (dish_id, base_preparation_id) DO NOTHING;

-- 8. Kitchen-wise Dish Availability
-- Note independent availability:
--   dish-006 (Mushroom pepper wrap)   -> UNAVAILABLE in HSR, AVAILABLE in WHITEFIELD
--   dish-003 (Ghee rice chicken bowl) -> AVAILABLE in HSR,   UNAVAILABLE in WHITEFIELD
INSERT INTO kitchen_dish_availability (id, company_id, kitchen_id, dish_id, is_available, unavailable_reason)
VALUES
  -- HSR Kitchen
  ('kda-hsr-001', 'comp-tableturn', 'HSR',        'dish-001', TRUE,  NULL),
  ('kda-hsr-002', 'comp-tableturn', 'HSR',        'dish-002', TRUE,  NULL),
  ('kda-hsr-003', 'comp-tableturn', 'HSR',        'dish-003', TRUE,  NULL),
  ('kda-hsr-004', 'comp-tableturn', 'HSR',        'dish-004', TRUE,  NULL),
  ('kda-hsr-005', 'comp-tableturn', 'HSR',        'dish-005', TRUE,  NULL),
  ('kda-hsr-006', 'comp-tableturn', 'HSR',        'dish-006', FALSE, 'Temporarily out of stock in HSR kitchen'),
  ('kda-hsr-007', 'comp-tableturn', 'HSR',        'dish-007', TRUE,  NULL),
  ('kda-hsr-008', 'comp-tableturn', 'HSR',        'dish-008', TRUE,  NULL),
  ('kda-hsr-009', 'comp-tableturn', 'HSR',        'dish-009', TRUE,  NULL),
  -- WHITEFIELD Kitchen
  ('kda-wf-001',  'comp-tableturn', 'WHITEFIELD', 'dish-001', TRUE,  NULL),
  ('kda-wf-002',  'comp-tableturn', 'WHITEFIELD', 'dish-002', TRUE,  NULL),
  ('kda-wf-003',  'comp-tableturn', 'WHITEFIELD', 'dish-003', FALSE, 'Temporarily out of stock in Whitefield kitchen'),
  ('kda-wf-004',  'comp-tableturn', 'WHITEFIELD', 'dish-004', TRUE,  NULL),
  ('kda-wf-005',  'comp-tableturn', 'WHITEFIELD', 'dish-005', TRUE,  NULL),
  ('kda-wf-006',  'comp-tableturn', 'WHITEFIELD', 'dish-006', TRUE,  NULL),
  ('kda-wf-007',  'comp-tableturn', 'WHITEFIELD', 'dish-007', TRUE,  NULL),
  ('kda-wf-008',  'comp-tableturn', 'WHITEFIELD', 'dish-008', TRUE,  NULL),
  ('kda-wf-009',  'comp-tableturn', 'WHITEFIELD', 'dish-009', TRUE,  NULL)
ON CONFLICT (id) DO NOTHING;

-- 9. Sample Orders (for integration testing)
INSERT INTO orders (id, company_id, kitchen_id, order_source, order_status, order_total)
VALUES
  ('ord-sample-001', 'comp-tableturn', 'HSR',        'COUNTER',  'CREATED', 62000),
  ('ord-sample-002', 'comp-tableturn', 'WHITEFIELD', 'TABLE_QR', 'CREATED', 30500)
ON CONFLICT (id) DO NOTHING;

-- 10. Sample Order Items
-- ord-sample-001: 2 x 22000 (44000) + 1 x 18000 (18000) = 62000 (INR 620.00)
-- ord-sample-002: 1 x 16000 (16000) + 1 x 14500 (14500) = 30500 (INR 305.00)
INSERT INTO order_items (id, order_id, dish_id, quantity, unit_price, item_subtotal)
VALUES
  ('oi-sample-001', 'ord-sample-001', 'dish-001', 2, 22000, 44000),
  ('oi-sample-002', 'ord-sample-001', 'dish-002', 1, 18000, 18000),
  ('oi-sample-003', 'ord-sample-002', 'dish-004', 1, 16000, 16000),
  ('oi-sample-004', 'ord-sample-002', 'dish-006', 1, 14500, 14500)
ON CONFLICT (id) DO NOTHING;
