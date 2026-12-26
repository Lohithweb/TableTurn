# Kitchen Ticket Recovery – Disconnect/Reconnect Test

**Date:** 26 December 2026
**Task:** Recover missed kitchen updates after a dropped connection
**Environment:** Isolated Docker Compose QA setup (`tableturn-recovery-test`)
**Kitchen tested:** HSR

## Test procedure

1. Opened the Kitchen Display and confirmed existing tickets were loaded.
2. Disconnected the browser using DevTools Network Offline mode.
3. Created a new HSR kitchen order through the API while the display was offline.
4. Reconnected the browser by restoring Network to No throttling.
5. Checked that the missed ticket appeared in the Kitchen Display.
6. Waited 10 seconds and checked that the ticket was not duplicated.

## Test evidence

- Test order ID: `6c4bf7f1-4392-4651-aec6-0b2ad82b1471`
- Kitchen: `HSR`
- Order status: `CREATED`
- The display recovered the missed order after reconnection.
- Recovered ticket count increased from 4 to 5.
- The recovered order appeared exactly once after the additional 10-second check.
- Existing tickets were preserved.

## Automated checks

- Backend TypeScript/Prisma build: PASS
- Frontend TypeScript/Vite production build: PASS
- Docker smoke tests: PASS
- Order-source persistence checks (COUNTER, CAPTAIN, TABLE_QR, ORDER_DESK): PASS
- Invalid transition, persisted state, kitchen availability and input validation checks: PASS
- `git diff --check`: PASS

## Result

**PASS** – The disconnected kitchen display recovered the missed HSR ticket after reconnecting, with no duplicate observed during the test.

**Test note:** The new order was submitted through the API while the Kitchen Display browser was offline. The test validates recovery by the display after reconnection.
