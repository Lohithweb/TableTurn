# TableTurn — Database Relationships

## Entity-Relationship Diagram

```mermaid
erDiagram
  COMPANIES ||--o{ OUTLETS : "has"
  COMPANIES ||--o{ KITCHENS : "owns"
  OUTLETS ||--o{ KITCHENS : "contains"
  COMPANIES ||--o{ STAFF_USERS : "employs"
  KITCHENS o|--o{ STAFF_USERS : "assigned to"
  COMPANIES ||--o{ BRANDS : "owns"
  BRANDS ||--o{ MENU_DISHES : "offers"
  COMPANIES ||--o{ SHARED_BASE_PREPARATIONS : "maintains"
  MENU_DISHES ||--o{ DISH_BASE_PREPARATIONS : "uses"
  SHARED_BASE_PREPARATIONS ||--o{ DISH_BASE_PREPARATIONS : "reused in"
  KITCHENS ||--o{ KITCHEN_DISH_AVAILABILITY : "tracks"
  MENU_DISHES ||--o{ KITCHEN_DISH_AVAILABILITY : "available in"
  COMPANIES ||--o{ ORDERS : "records"
  KITCHENS ||--o{ ORDERS : "fulfills"
  ORDERS ||--|{ ORDER_ITEMS : "contains"
  MENU_DISHES ||--o{ ORDER_ITEMS : "ordered as"
```

## Cardinality & Integrity Summary

| Relationship | Cardinality | Foreign Key(s) | Delete Rule | Business Rule Enforced |
| --- | --- | --- | --- | --- |
| `companies` -> `outlets` | `1 : N` | `outlets.company_id -> companies.id` | `RESTRICT` | Each company can have multiple outlets |
| `outlets` -> `kitchens` | `1 : N` | `(kitchens.outlet_id, kitchens.company_id) -> outlets(id, company_id)` | `RESTRICT` | Each outlet can have multiple kitchens within the same company |
| `companies` -> `staff_users` | `1 : N` | `staff_users.company_id -> companies.id` | `RESTRICT` | Staff belong to a valid company |
| `kitchens` -> `staff_users` | `0..1 : N` | `(staff_users.kitchen_id, staff_users.company_id) -> kitchens(id, company_id)` | `RESTRICT` | Optional kitchen assignment stays within the same company |
| `companies` -> `brands` | `1 : N` | `brands.company_id -> companies.id` | `RESTRICT` | Brands are scoped to a company |
| `brands` -> `menu_dishes` | `1 : N` | `(menu_dishes.brand_id, menu_dishes.company_id) -> brands(id, company_id)` | `RESTRICT` | Every dish belongs to a valid brand of the same company |
| `menu_dishes` <-> `shared_base_preparations` | `M : N` | `dish_base_preparations` composite FKs on `(dish_id, company_id)` and `(base_preparation_id, company_id)` | `CASCADE` (dish) / `RESTRICT` (base prep) | Base preparations are reusable across dishes and brands within the same company |
| `kitchens` <-> `menu_dishes` (via `kitchen_dish_availability`) | `M : N` | Composite FKs on `(kitchen_id, company_id)` and `(dish_id, company_id)`; `UNIQUE (kitchen_id, dish_id)` | `CASCADE` | Independent dish availability per kitchen; unavailable in one kitchen never affects another |
| `kitchens` -> `orders` | `1 : N` | `(orders.kitchen_id, orders.company_id) -> kitchens(id, company_id)` | `RESTRICT` | Orders always belong to the kitchen's real company |
| `orders` -> `order_items` | `1 : N` | `order_items.order_id -> orders.id` | `CASCADE` | Order line items are tied strictly to their parent order |
| `menu_dishes` -> `order_items` | `1 : N` | `order_items.dish_id -> menu_dishes.id` | `RESTRICT` | Ordered dish must exist; dishes referenced by orders cannot be hard-deleted |

## Key Tenant & Pricing Safety Guarantees

1. **No cross-company leakage:** Composite foreign keys `(id, company_id)` prevent linking a kitchen to another company's outlet, a dish to another company's brand, availability to another company's dish, or an order to another company's kitchen.
2. **Independent kitchen availability:** Each `(kitchen_id, dish_id)` pair has its own `is_available` flag. Disabling a dish in `HSR` leaves it untouched in `WHITEFIELD`.
3. **Server-side pricing integrity:** `order_items.unit_price` is always read from `menu_dishes.unit_price` inside a database transaction on the backend. The database enforces `CHECK (item_subtotal = quantity * unit_price)`, and the backend calculates `orders.order_total` as the sum of all `order_items.item_subtotal` values.
4. **No duplicate dishes in one order:** `UNIQUE (order_id, dish_id)` prevents duplicate rows for the same dish inside a single order.
