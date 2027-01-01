# Menu Preview QA Report — 1 January 2027

## Environment
- Database: Isolated PostgreSQL preview database
- Database name: tableturn_task3
- Application URL: http://127.0.0.1:3010
- This was a test environment, not client production.

## Test Results

| Test | Result |
|---|---|
| HSR menu API — 9 dishes | PASS |
| Whitefield menu API — 9 dishes | PASS |
| Apps order with missing App price | PASS — HTTP 409 PRICE_MISSING |
| HSR Own Site order | PASS — 22000 paise |
| Whitefield Own Site order | PASS — 18000 paise |
| PostgreSQL order persistence | PASS — both records verified |

## Verified Orders

| Kitchen | Order ID | Price Channel | Status | Total |
|---|---|---|---|---:|
| HSR | df66ec82-ffe4-4b7f-9cfc-08e53a0741d4 | OWN_SITE | CREATED | 22000 |
| WHITEFIELD | d7f90119-9efd-4eed-9368-79339937c983 | OWN_SITE | CREATED | 18000 |

## Open Data
- App prices remain NULL in the preview seed data.
- Prep times remain NULL.
- No prices or preparation times were invented.
- Client decisions that remain open must not be treated as approved.

## Scope
These results verify the tested preview API and database behavior only.
They do not establish production readiness or client data approval.
