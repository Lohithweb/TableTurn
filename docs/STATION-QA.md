# TableTurn | Station QA preview

Local test build only. Client routing and written approval are outstanding. No production authentication. Do not deploy or merge as-is.

## Windows

Extract the entire project to a new folder, open Docker Desktop in Linux container mode, then double-click Start-QA.cmd. Alternatively run `docker compose up --build --wait` in this folder. The first build needs internet. Stop with Stop-QA.cmd or `docker compose down`. The local QA volume keeps test orders. Port 3010 must be free.

- Order entry at http://127.0.0.1:3010/
- Station A at http://127.0.0.1:3010/?station=A
- Station B at http://127.0.0.1:3010/?station=B

Keep the two stations open in separate tabs at HSR Layout. Wait for Live. Existing sample orders may be visible. Compare new order IDs with the receipt.

1. Order one Butter chicken rice bowl. Only A receives it.
2. Order one Paneer makhani rice bowl. Only B receives it.
3. Order both together. Both screens show the same order ID. Each sees only its line.
4. Repeat from Whitefield. No new ticket should reach HSR.
5. Check the active API with `docker compose exec app npm run smoke`. This writes test orders.

## Scope

Local copy based on TableTurn main 274c03d and the recovery work in PR #3 at 07048cb. The Kitchen Display button opens Narra's separate all-kitchen recovery view. Use Stations for this test. Earlier project notes describe other builds. This README supersedes their startup instructions.

The station server is gated by STATION_QA=1. The nine synthetic seed IDs are split by odd (A) and even (B) suffixes only for this exercise. No physical station names or recipe mappings are inferred. Replace this isolated routing table in backend/src/stations.ts only after client approval. Kitchen/room selection is a QA filter, not staff authorization. Unmapped items have no route.

The root Compose file uses only the original schema.sql and seed.sql from 672e718. There is no supplemental client menu or price migration. Use this entire folder separately. Do not overwrite the team's checkout. To integrate later, reconcile the PR and current schema first.

The backend emits new-ticket or ticket-updated after successful writes through this API. A reconnect refreshes the active station snapshot, including cancellations. Socket.io rooms are process-local. The older kitchen-wide recovery API has separate known cursor and cancellation limitations. Its implementation is outside this station test.

## Evidence

See docs/evidence for browser captures and actual results. Local tests used Chromium, Node 22 and PostgreSQL with the sample SQL. Docker and Windows startup were not exercised here. Timings measure request start or order-button click to browser-observed visible ticket. This is a local sample, not a guarantee under load.

Optional automated run with the app active on port 3010 and Python Playwright installed. Set CHROME_PATH to a Chromium executable and run `python docs/stations_test.py` from the project root. It writes test orders, cancels one of them and saves two screenshots.
