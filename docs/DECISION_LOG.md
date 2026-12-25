# Decision Log – TableTurn Phase 1

## Decision 001: Duplicate SKU Clarification

- Date: 24 Dec 2026
- Client: Ananya Rao
- Reference: BOWLFUL_BRANDS_MENU_09DEC.xlsx
- BRD Reference: Section 8 – Existing Data
- Category: Menu Data / Duplicate SKU
- Status: Open – Awaiting Full Client Response

### Identified Duplicate SKUs

| SKU | Dish 1 | Dish 2 | Status |
|---|---|---|---|
| BO102 | Paneer Makhani Rice Bowl | Thai Green Curry Bowl | Open |
| BO103 | Rajma Chawal Bowl | Veg Mini Thali | Open |
| BO114 | Egg Curry Rice Bowl | Cold Coffee | Open |
| WR125 | Loaded Fries | Mushroom Pepper Wrap | Open |

### Original Client Response

Ananya replied:

> Thank you for the detail on the duplicate SKUs. Please keep BO102, BO103, BO114 and WR125 open in your decision log. I have not decided the correct unique SKU for any of them, so do not assume a mapping and do not change the original menu data. Please also keep the duplicate-SKU item open until I reply in full.
>
> Regards, Ananya

### Confirmed Instructions

1. Keep all four SKU entries open.
2. Do not assume any SKU mapping.
3. Do not modify the original menu data.
4. Keep the duplicate-SKU Change Request open until the client provides a full response.

### Next Action

Wait for the client's complete clarification before making any changes to the menu data.

---

## Decision 002: Friday Status Update – Client Acknowledgement

- Date: 24 Dec 2026
- Client: Ananya Rao
- Reference: Week 2 Friday Status Update
- GitHub Documentation: https://github.com/Lohithweb/TableTurn/tree/main/docs
- Category: Project Status / Client Acknowledgement
- Status: Received – Not Reviewed / Not Approved

### Original Client Response

Ananya replied:

> Thank you for sharing the GitHub link and the Week 2 status update. I have received it.
>
> I have not reviewed the repository and I am not approving anything in this reply. The duplicate SKU items BO102, BO103, BO114 and WR125 stay open in your decision log, as I asked before. The Week 2 change request on kitchen-wise menu availability also stays open until I reply in full on point 3 of the questions you raised.
>
> Regards, Ananya

### Confirmed Instructions

1. The GitHub link and Week 2 status update have been received.
2. The repository has not yet been reviewed by the client.
3. No client approval has been granted.
4. BO102, BO103, BO114 and WR125 must remain open.
5. The Week 2 Change Request regarding kitchen-wise menu availability must remain open.
6. Wait for Ananya's complete response on Point 3 of the questions raised.

### Next Action

1. Keep both Change Requests open.
2. Wait for the client's complete response on Point 3.
3. Do not close the Change Requests or make related changes without client confirmation.
4. Update this Decision Log after receiving the client's full response.

---

## Decision 003: Week 2 – Friday Status Update

- Date: 24 Dec 2026
- Category: Weekly Project Status
- Status: Sent to Client – Received

### What You Finished

1. Reviewed the TableTurn BRD and client menu file.
2. Identified four duplicate SKU entries: BO102, BO103, BO114 and WR125.
3. Prepared and sent a Change Request with Impact, Effort and Risk.
4. Received Ananya's response regarding duplicate SKUs.
5. Updated the Decision Log with the client's clarification.
6. Shared the GitHub documentation link with the client.

### What You Will Do Next

1. Wait for Ananya's complete clarification on the duplicate SKUs.
2. Wait for the complete response on Point 3 regarding kitchen-wise menu availability.
3. Update the Decision Log after receiving client confirmation.
4. Modify menu data only after client approval.
5. Continue with the next project tasks according to the roadmap.

### Anything Blocking You

1. Final unique SKU mapping for BO102, BO103, BO114 and WR125 is pending.
2. Kitchen-wise menu availability Change Request is awaiting the client's full response on Point 3.
3. Client repository review and approval are pending.

### GitHub Documentation Shared

https://github.com/Lohithweb/TableTurn/tree/main/docs

---

## Decision 004: Prisma Schema Discussion and Team Update

- Category: Database Schema
- Reference: TableTurn Prisma Schema
- Status: Current Schema Approach Retained – Pending Project Lead / Client Confirmation for Open Items

### Current Schema Relationship

The team will retain the following relationship:

MenuItem → MenuItemBasePrep → BasePrep → Station

### Schema Details

1. No direct Station relationship will be added to MenuItem.
2. Station remains linked to BasePrep.
3. MenuItem can be associated with multiple BasePreps through MenuItemBasePrep.
4. Duplicate SKU records BO102, BO103, BO114 and WR125 will be preserved without changes.
5. MenuItem prices and outlet availability models are included in the current Prisma schema.
6. Prisma formatting and validation were reported successful by the teammate.

### Pending Schema Decisions

The following requirements remain open until project lead/client confirmation:

1. Time Slots – Whether a separate model is required.
2. Choices – Whether a separate model is required.
3. Portions – Whether a separate model is required.

### Migration Status

1. No migrations will be created based on assumptions.
2. Pending schema parts will not be finalized until confirmation is received.
3. The existing original client menu data must be preserved.

### Teammate's Confirmed Next Actions

1. Continue menu data validation and preparation.
2. Preserve the original client menu data.
3. Keep duplicate SKU records unchanged.
4. Wait for confirmation on Time Slots, Choices and Portions.
5. Share menu validation findings when ready.
6. Do not create migrations or finalize pending schema parts until further confirmation.

### Next Action

Wait for project lead/client confirmation on Time Slots, Choices and Portions. Review the teammate's menu validation findings before proceeding with further implementation.

---

## Overall Project Status – Week 2

| Item | Status | Next Action |
|---|---|---|
| Duplicate SKUs – BO102, BO103, BO114, WR125 | Open | Await full client clarification |
| Kitchen-wise Menu Availability Change Request | Open | Await full response on Point 3 |
| Week 2 Friday Status Update | Sent – Received | Await repository review |
| Client Repository Review | Pending | Await client feedback |
| Client Approval | Not Received | Await approval |
| MenuItem → BasePrep → Station Relationship | Retained by team | Continue current schema approach |
| Time Slots | Pending | Await confirmation |
| Choices | Pending | Await confirmation |
| Portions | Pending | Await confirmation |
| Prisma Migration | Not Created | Wait for confirmation |
| Menu Data Validation | In Progress | Await teammate's findings |

### Important Notes

1. Client acknowledgement of the GitHub link and status update does not mean repository review, approval or acceptance.
2. All four duplicate SKU records must remain unchanged.
3. Kitchen-wise menu availability Change Request remains open.
4. The current Prisma schema approach is the team's retained design direction, not a final client approval of all schema requirements.
5. No original menu data changes or pending schema migrations should be made without the required confirmation.

## Decision 005 – Read-only Database Validation

Status: Validation Completed – Clarifications Pending

Findings:
- Missing BasePrep links: 0
- Invalid BasePrep links: 0
- Station-name mismatches: 22 records across 9 combinations
- App prices: 35 records for 35 unique items
- Own Site prices: 40 records for 40 unique items
- Company records: 0
- Outlet records: 0

Actions:
- Original database and client menu data remain unchanged.
- Station mappings require confirmation.
- Outlet-wise pricing requires clarification.
- No automatic mapping or pricing changes will be applied.
