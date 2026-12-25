# TableTurn — Sample Test Data

> **Note:** These records are synthetic test fixtures seeded by `database/seed.sql` and aligned with the Week 2 Task 3 frontend preview (`frontend/src/mocks/menuData.ts`). They are **not** approved production SKUs, client pricing, or credentials.

## Organization Hierarchy

- **Company:** `comp-tableturn` — `TableTurn Hospitality`
- **Outlets:**
  - `outlet-hsr` — `HSR Layout Outlet` (`HSR`)
  - `outlet-whitefield` — `Whitefield Outlet` (`WHITEFIELD`)
- **Kitchens:**
  - `HSR` — `HSR Layout` (outlet: `outlet-hsr`)
  - `WHITEFIELD` — `Whitefield` (outlet: `outlet-whitefield`)
- **Brands:**
  - `brand-bowlful` — `Bowlful`
  - `brand-wrapstreet` — `WrapStreet`
  - `brand-desi-dabba` — `Desi Dabba`
- **Staff Users (non-secret, `password_hash = NULL`):**
  - `staff-001` — Aniket Radadiya (`MANAGER`, kitchen: `HSR`)
  - `staff-002` — HSR Order Desk Staff (`CASHIER`, kitchen: `HSR`)
  - `staff-003` — Whitefield Captain (`CAPTAIN`, kitchen: `WHITEFIELD`)

## Sample Menu Dishes & Kitchen-wise Availability

Prices are stored in **integer INR paise** (`22000` = `₹220.00`).

| Dish ID | Dish Name | Brand ID (`Brand`) | Unit Price (Paise) | Display Price | `HSR` Availability | `WHITEFIELD` Availability |
| --- | --- | --- | ---: | ---: | --- | --- |
| `dish-001` | Butter chicken rice bowl | `brand-bowlful` (`Bowlful`) | `22000` | `₹220.00` | Available | Available |
| `dish-002` | Paneer makhani rice bowl | `brand-bowlful` (`Bowlful`) | `18000` | `₹180.00` | Available | Available |
| `dish-003` | Ghee rice chicken bowl | `brand-bowlful` (`Bowlful`) | `21000` | `₹210.00` | Available | **Unavailable** |
| `dish-004` | Chicken wrap | `brand-wrapstreet` (`WrapStreet`) | `16000` | `₹160.00` | Available | Available |
| `dish-005` | Paneer tikka wrap | `brand-wrapstreet` (`WrapStreet`) | `15000` | `₹150.00` | Available | Available |
| `dish-006` | Mushroom pepper wrap | `brand-wrapstreet` (`WrapStreet`) | `14500` | `₹145.00` | **Unavailable** | Available |
| `dish-007` | Veg mini thali | `brand-desi-dabba` (`Desi Dabba`) | `17000` | `₹170.00` | Available | Available |
| `dish-008` | Veg deluxe thali | `brand-desi-dabba` (`Desi Dabba`) | `23000` | `₹230.00` | Available | Available |
| `dish-009` | Chicken thali | `brand-desi-dabba` (`Desi Dabba`) | `25000` | `₹250.00` | Available | Available |

### Key Two Sample Dishes (for quick integration checks)
1. **`dish-001` — Butter chicken rice bowl** (`brand-bowlful`, `22000` paise / `₹220.00`, Available in both `HSR` and `WHITEFIELD`)
2. **`dish-002` — Paneer makhani rice bowl** (`brand-bowlful`, `18000` paise / `₹180.00`, Available in both `HSR` and `WHITEFIELD`)

*(Additional cross-kitchen verification pair: `dish-006` is unavailable in `HSR` and available in `WHITEFIELD`; `dish-003` is available in `HSR` and unavailable in `WHITEFIELD`.)*

## Shared Base Preparations (Reuse Check)

| Base Prep ID | Name | Unit | Reused By Dishes |
| --- | --- | --- | --- |
| `base-makhani-gravy` | Makhani Gravy Base | `ml` | `dish-001`, `dish-002` |
| `base-steamed-rice` | Steamed Basmati Rice | `g` | `dish-001`, `dish-002`, `dish-007`, `dish-008`, `dish-009` |
| `base-ghee-rice` | Ghee Rice Base | `g` | `dish-003` |
| `base-tortilla-wrap` | Whole Wheat Wrap Sheet | `piece` | `dish-004`, `dish-005`, `dish-006` |
| `base-dal-tadka` | Dal Tadka Base | `ml` | `dish-007`, `dish-008`, `dish-009` |

## Sample Orders & Order Items

| Order ID | Kitchen | Order Source | Status | Order Total (Paise) | Display Total | Items |
| --- | --- | --- | --- | ---: | ---: | --- |
| `ord-sample-001` | `HSR` | `COUNTER` | `CREATED` | `62000` | `₹620.00` | `dish-001` × 2 (`44000`) + `dish-002` × 1 (`18000`) |
| `ord-sample-002` | `WHITEFIELD` | `TABLE_QR` | `CREATED` | `30500` | `₹305.00` | `dish-004` × 1 (`16000`) + `dish-006` × 1 (`14500`) |
