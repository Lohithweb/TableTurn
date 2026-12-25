# TableTurn · Kitchen menu
One React 18 order screen, one Node 22 / Express API and one PostgreSQL 16 database accessed through Prisma. This local QA build has no staff authentication. Use test orders only.

## Start here
Open Docker Desktop in Linux containers mode. On Windows double-click Start-QA.cmd in this directory or run the following from this directory.

```sh
docker compose up --build --wait
docker compose ps
docker compose exec app npm run smoke
```

Visit http://127.0.0.1:3003 and http://127.0.0.1:3003/health. Use the root Dockerfile and Compose setup. The older backend-only Dockerfile is not a full project launcher. Stop with Stop-QA.cmd or `docker compose down`. Do not delete the volume if you need saved orders.

## Which menu is running?
- Repository checkout uses Ankit's nine sample dishes. Website orders are enabled. Apps stays disabled because these fixtures contain no app prices.
- The private QA package includes compose.override.yaml and database/private/menu.sql. Keep both out of Git. Docker Compose loads the override automatically and creates a separate QA volume for the 40-dish workbook. Use this package for the full menu and app-price checks. Do not run both versions on the same port at once.
- The two original SQL files are unchanged. PostgreSQL first loads schema.sql and seed.sql. Migration 001 adds nullable app price and preparation time and the order price channel. Private menu rows use the menu- prefix, preserving old sample rows and orders. Initializers run on first use of each volume. This is a local QA setup, not a migration for a production database.

## Using the screen
Choose a kitchen, a price list and an order source. Press / to search, select a brand or tap a dish photo to see dishes with the same base. Hearts save favourites on this browser. The compact previews use illustrative imagery. On a phone, tap View order to choose a source and submit.

## Review
Use [Narra's checklist](docs/NARRA-QA.md) for this build. The earlier project notes are historical. The existing SQL.js tests are preserved under backend/scripts and run with npm test after npm ci in backend. The active API starts from backend/src/index.ts. Earlier UI samples are archived in frontend/test-fixtures. For the current PostgreSQL service use the smoke command above.
