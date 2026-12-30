# Kitchen Ticket Recovery – Disconnect/Reconnect Test

**Latest verification date:** 30 December 2026
**Task:** Recover missed kitchen tickets and refresh ticket status after reconnection
**Environment:** Docker Compose
**Kitchen tested:** HSR Layout

## 1. Missed Ticket Recovery Test

### Test procedure

1. Opened the Kitchen Display and confirmed 19 existing tickets were loaded.
2. Disconnected the Kitchen Display browser using Chrome DevTools Network Offline mode.
3. Confirmed the display showed Offline and preserved existing tickets.
4. Created a new HSR order through the Order Creation page in a separate browser while the Kitchen Display remained offline.
5. Restored the Kitchen Display browser network connection.
6. Clicked Recover tickets.
7. Confirmed the missed ticket appeared in the Kitchen Display.
8. Checked that the recovered ticket appeared only once.

### Test evidence

- Test order ID: `c71f5f06-31d9-4f75-9f72-e76663da355c`
- Kitchen: `HSR`
- Order source: `COUNTER`
- Initial order status: `CREATED`
- Ticket count before disconnect: 19
- Ticket count after reconnect: 20
- The missed ticket appeared after recovery.
- The recovered ticket appeared exactly once.
- Existing tickets were preserved.

**Result: PASS** – The Kitchen Display recovered the missed ticket after reconnection without creating a duplicate.

## 2. Existing Ticket Status Refresh Test

### Test procedure

1. Used the recovered HSR order from the previous test.
2. Kept the Kitchen Display disconnected.
3. Changed the order status from `CREATED` to `CANCELLED` using the backend PATCH status API while the Kitchen Display was disconnected.
4. Confirmed the API response returned `CANCELLED`.
5. Reconnected the Kitchen Display.
6. Clicked Recover tickets.
7. Confirmed the existing ticket displayed the updated `CANCELLED` status.
8. Verified that the ticket count remained 20 and no duplicate ticket appeared.

### Test evidence

- Test order ID: `c71f5f06-31d9-4f75-9f72-e76663da355c`
- Previous status: `CREATED`
- Updated status: `CANCELLED`
- Ticket count after status refresh: 20
- Existing ticket status was refreshed after reconnection.
- No duplicate ticket was created.

**Test note:** The cancellation status was changed through the backend PATCH API. It was not performed through a cancellation button in the frontend.

**Result: PASS** – The Kitchen Display refreshed the existing ticket's status after reconnection without duplicating the ticket.

## 3. Previous Recovery Test Evidence

A previous disconnect/reconnect test was documented on 27 December 2026.

- Test order ID: `1868695c`
- Kitchen: `HSR`
- Order status: `CREATED`
- Ticket count before disconnect: 16
- Ticket count after reconnect: 17
- Repeated recovery did not produce a duplicate.
- Existing tickets were preserved.

**Result: PASS**

## 4. Build and Validation Checks

| Check | Result |
|---|---|
| Backend TypeScript/Prisma build | PASS |
| Frontend TypeScript/Vite production build | PASS |
| Docker app container health | PASS |
| Docker database container health | PASS |
| `git diff --check` | PASS |

## 5. Overall Result

**PASS** – The kitchen recovery implementation was verified for:

- Recovering tickets created while the Kitchen Display was disconnected.
- Refreshing existing ticket statuses after reconnection.
- Avoiding duplicate tickets during repeated recovery.
- Preserving previously loaded tickets.
- Passing frontend and backend production builds.

The disconnect/reconnect and status-refresh scenarios passed in the HSR Kitchen Display test environment.
