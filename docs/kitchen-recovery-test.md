# Kitchen Ticket Recovery – Disconnect/Reconnect Test

**Date:** 27 December 2026
**Task:** Recover missed kitchen updates after a dropped connection
**Environment:** Docker Compose (`tableturn-narra-sample`)
**Kitchen tested:** HSR Layout

## Test procedure

1. Opened the Kitchen Display and confirmed 16 existing tickets were loaded.
2. Disconnected the Kitchen Display browser using Chrome DevTools Network Offline mode.
3. Confirmed the display showed Offline and preserved existing tickets.
4. Created a new HSR order through the Order Creation page in a separate browser while the Kitchen Display remained offline.
5. Restored the Kitchen Display browser network connection.
6. Confirmed the missed ticket appeared after reconnection.
7. Clicked Recover tickets again and checked that the recovered ticket was not duplicated.

## Test evidence

- Test order ID shown in the display: `1868695c`
- Kitchen: `HSR`
- Order status: `CREATED`
- Order creation time: 26 December 2026, 20:47:19
- Ticket count before disconnect: 16
- Ticket count after reconnect: 17
- The recovered ticket appeared in the Kitchen Display.
- After another recovery request, the ticket count remained 17.
- The recovered ticket appeared exactly once in the displayed list.
- Pending tickets: 0
- Existing tickets were preserved.

## Automated and build checks

- Backend TypeScript/Prisma build: PASS
- Frontend TypeScript/Vite production build: PASS
- Docker app container health: PASS
- Docker database container health: PASS

## Result

**PASS** - The HSR Kitchen Display recovered the ticket created while it was disconnected. Repeating the recovery request did not produce a duplicate in the displayed list.

**Test note:** The order was created through the Order Creation page in a separate browser while the Kitchen Display browser was offline. The Kitchen Display reconnected and recovered the missed ticket.
