# TableTurn frontend — Week 2 Task 3

React 18 + TypeScript + Vite, plain CSS. Built for the staff order-entry UI. It runs independently of the database/backend, using explicitly labelled synthetic fixtures. This is NOT a completed end-to-end implementation, actual menu data, a database, authentication, or a real order API. No dine-in, combos, Bowlful Fit, QR scanning or later modules are included.

## Local setup (VS Code)

1. Install Node.js 22 and Git on your computer. Verify `node --version` and `npm --version`.
2. Open your existing TableTurn repository folder in VS Code. If not yet cloned, use:
   ```sh
   git clone https://github.com/Lohithweb/TableTurn.git
   cd TableTurn
   ```
3. Check `git status`. If no uncommitted work or branch conflicts, use `git switch main` and `git pull --ff-only origin main`. Create your own working branch: `git switch -c frontend/week2-order-creation` (or switch to your existing personal branch).
4. Copy the included **frontend** directory into the repository root beside **backend**. Do not overwrite teammates' files.
5. In VS Code Terminal (at the repo root):
   ```sh
   cd frontend
   npm ci
   npm run dev
   ```
6. Open the local URL printed by Vite (usually http://localhost:5173). Ctrl+C stops the development server.
7. Run mock adapter checks: `npm run test:mock`. These do not verify server pricing, storage or status changes.
8. Run a production build: `npm run build`. Preview locally: `npm run preview`.

## Structure
- `src/pages/OrderCreation.tsx`: page orchestration/state.
- `src/components/OrderSource.tsx`: four source labels, no dine-in workflow.
- `src/components/MenuItems.tsx`: menu search, brand filter, add item.
- `src/components/OrderSummary.tsx`: quantities, estimated total, submit button.
- `src/services/api.ts`: mock OrderService adapter (browser-only).
- `src/mocks/menuData.ts`: synthetic dishes, prices, per-kitchen availability.
- `src/types/order.ts`: proposed TypeScript interface, not the finalized backend API.
- `src/styles.css`: responsive visual styles.

## Demo checklist
- Select Counter, Captain, Table QR and Order desk in turn; create demo orders.
- Add two items; adjust quantities; check the demo response amount.
- Verify disabled mock sold-out items; switching kitchens clears the cart after confirmation.
- Search/filter by brand; test at desktop and narrow mobile widths.
- Demo IDs/statuses are simulated; no orders persist after refresh. No real database or server-side total verification is claimed.

## Integrate with Kunal
1. Confirm endpoint paths, source enum values and approved source mapping, authenticated kitchen context, dish IDs, prices/currency units, initial status, lifecycle, auth/token or cookie, CORS and errors.
2. Implement a real HTTP adapter satisfying OrderService in `src/services/api.ts` (or separate file), using the actual API. `VITE_API_BASE_URL` is a proposed public base URL; never put secrets in Vite variables. Use auth from the approved first slice; never trust kitchen selection or client prices on the backend.
3. Replace synthetic menu data with live API output. Send dish IDs, quantities and source, not client-calculated prices. Display returned server total, order ID and status. Replace the mock banner/receipt wording only once live integration works. Do not silently fall back to fixtures on errors.
4. Test actual backend with curl/Postman: four saved source values; two dishes with altered client prices and correct authoritative server total; illegal status transition returns error and persisted status unchanged. Narra can use these for acceptance evidence.
5. These exact request/response types are proposals until Kunal confirms. Table QR and other source labels do not authorize dine-in functionality.

## Push only this frontend
Run from the repo root (not inside frontend):
```sh
git status
git add frontend
git commit -m "Add Task 3 order creation frontend preview"
git push -u origin frontend/week2-order-creation
```
Open a pull request for team review. Do not commit secrets or node_modules. Repository is public; do not include confidential client documents or actual data.

## CI and deployment later
Use Node.js 22 in GitHub Actions for `npm ci` and `npm run build` in frontend. The included workflow example is intentionally not active; place it in the root .github/workflows folder only when the team agrees. The Vite output is `dist/`. A Render static frontend deployment can build from frontend and publish dist after live integration, authentication, CORS and QA. Coordinate the backend URL and deployment configuration with Kunal. Do not publish the mock preview as a production app.
PostgreSQL + Prisma, Express/NestJS, Redis + BullMQ and Socket.io server-side ticket features are not implemented here. Socket.io client integration is reserved until an approved task requires real-time tickets.
