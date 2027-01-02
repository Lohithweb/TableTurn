# TableTurn – Week 2 Progress Report

**Report date:** 25 December 2026  
**Project:** TableTurn – Ordering and Kitchen Core  
**Contributor:** Narra Sivaparvathi

## 1. Work Completed

The following menu-related technical work and evidence have been prepared:

- Loaded and reviewed 40 client menu records in the implementation environment.
- Prepared menu validation results and supporting CSV reports.
- Recorded Own Site and Apps prices supplied in the source data.
- Preserved duplicate SKU records without merging or deleting them.
- Identified missing App prices and packaging values.
- Prepared five screenshots as implementation evidence.
- Documented unresolved requirements based on the client's 25 December clarifications.

## 2. Validation Summary

| Validation item | Result |
|---|---:|
| Menu records checked | 40 |
| Validation errors | 0 |
| Validation warnings | 22 |
| Missing App prices | 5 |
| Missing packaging values | 9 |
| Duplicate SKU groups | 4 |
| MenuItem–BasePrep links reported | 40 |

See `menu-validation-summary.md` for details.

Supporting reports:
- `app-price-missing-report.csv`
- `station-mismatch-report.csv`

## 3. Pricing Status

- The client confirmed the supplied Own Site and Apps prices.
- Separate outlet-wise prices are not available or required under the current clarification.
- Where two App prices differ, the higher supplied App price is to be used.
- Five missing App prices remain unresolved.
- Missing prices have not been inferred from Own Site prices.

## 4. Station and BasePrep Status

- Station names and mappings remain subject to client confirmation.
- Station review candidates are documented separately.
- No similar-looking station names have been assumed equivalent.
- The source material reports 24 BasePrep records, while technical implementation materials indicate 36. This discrepancy remains open for verification.
- No additional station mapping or schema changes should be made before approval.

## 5. Other Open Data Issues

- Nine packaging values are missing.
- Four duplicate SKU groups remain unchanged.
- Time slots, choices and portion options have not been confirmed.
- Promised Ready Time and Rider Handover Code requirements remain undecided.

## 6. Database and Architecture Status

The implementation team has performed PostgreSQL and Prisma technical work. However, the client clarified on 25 December that the database technology has not been decided.

Therefore:
- PostgreSQL and Prisma must be treated as implementation work in progress, not client-approved architecture.
- No further schema changes or migrations should be applied until approval.
- Existing technical work must not be represented as final architecture approval.

## 7. Evidence Included

- `menu-validation-summary.md`
- `app-price-missing-report.csv`
- `station-mismatch-report.csv`
- `screenshots/01-menu-management.png`
- `screenshots/02-duplicate-sku-WR125.png`
- `screenshots/03-missing-app-price-WR123.png`
- `screenshots/04-menu-item-details-WR125.png`
- `screenshots/05-kitchen-overview.png`

## 8. Client Clarifications – 25 December 2026

The following decisions remain open:

- Database technology.
- Kitchen station structure and station mapping.
- Time slots.
- Menu choices.
- Portion options.
- MenuItemPrice, Station and MenuItemOutlet model requirements.
- Promised Ready Time.
- Rider Handover Code.

Outlet-wise pricing is clarified: separate outlet-specific prices are not required based on the current client response.

## 9. Data Protection and Next Steps

- Preserve original client data.
- Do not invent missing values or business rules.
- Do not merge or delete duplicate SKUs without approval.
- Continue using the existing BRD as the reference.
- Wait for client/project approval before further schema changes, migrations or final architecture decisions.

**Overall status:** Menu validation and supporting evidence are prepared. Remaining data issues and design decisions are documented and pending confirmation.
