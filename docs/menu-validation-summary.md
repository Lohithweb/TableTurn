# Menu Validation Summary

**Report date:** 25 December 2026  
**Project:** TableTurn – Week 2  
**Scope:** Client menu data validation and unresolved items

## 1. Validation Overview

| Validation item | Result |
|---|---:|
| Menu records checked | 40 |
| Validation errors | 0 |
| Validation warnings | 22 |
| Missing App prices | 5 |
| Missing packaging values | 9 |
| Duplicate SKU groups | 4 |
| MenuItem–BasePrep links reported | 40 |

These are technical validation results. They do not represent client approval of the database design or unresolved business rules.

## 2. Pricing

- The client confirmed that the supplied Own Site and Apps prices should be used.
- No separate outlet-wise prices are available or required based on the current clarification.
- Where two App prices differ, use the higher supplied App price. The client indicated that Harish will correct the source data later.
- Five App prices are missing. They remain unresolved; Own Site prices must not be copied as substitutes.

See `app-price-missing-report.csv`.

## 3. Station Review

- Station names and mappings have not received formal client confirmation.
- The technical validation materials contain station review candidates.
- Similar-looking names must not be treated as equivalent without confirmation.
- Do not finalize or change station mappings until the client confirms them.

See `station-mismatch-report.csv`.

## 4. Other Data Issues

- Nine packaging values are missing and remain open.
- Four duplicate SKU groups are retained as supplied. Do not merge or delete records without approval.
- The source material reports 24 BasePrep records, while the technical database report indicates 36. This discrepancy requires verification.
- No missing values should be inferred from unrelated fields.

## 5. Client Clarifications – 25 December 2026

The client has not yet decided or confirmed:

- Database technology.
- Kitchen station structure and station mapping.
- Time slots.
- Menu choices.
- Portion options.
- Requirements for MenuItemPrice, Station and MenuItemOutlet models.
- Promised Ready Time.
- Rider Handover Code.

The implementation team's PostgreSQL and Prisma work is technical work in progress, not confirmation that the client has approved that database architecture.

## 6. Data Protection and Next Steps

- Preserve the original client menu data.
- Keep duplicate SKUs and missing values visible.
- Do not invent outlet prices, App prices, packaging, stations, time slots, choices or portions.
- Do not apply further schema changes or migrations until the required approval is received.
- Continue using the existing BRD as the reference.

**Overall status:** Initial menu validation evidence is prepared. Several data issues and design decisions remain open pending client confirmation.
