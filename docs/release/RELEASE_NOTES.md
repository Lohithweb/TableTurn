\# TableTurn – Release Notes



\*\*Version:\*\* 1.0.0 (Release Candidate – Not yet released)  

\*\*Date:\*\* 2 January 2027  

\*\*Project:\*\* TableTurn – Bowlful Kitchens Pvt. Ltd.



\## 1. Overview



This release candidate records the current ordering and kitchen-management implementation, along with Week 4 build, integration-test, and security-scan evidence.



It is not yet an approved production release.



\## 2. Functionality covered by testing



The backend integration test suite covers:



\- Database setup, migrations, and seed data.

\- Health checks and kitchen/dish endpoints.

\- Order creation from supported order sources.

\- Server-side price calculation and protection against client-side price tampering.

\- Adding items to orders and recalculating totals.

\- Kitchen availability checks.

\- Transaction rollback and input validation.

\- Handling unknown orders.



Kitchen ticket recovery and kitchen switching changes are also included in the current development branch and should undergo final release review.



\## 3. Build and test results



\- Backend integration tests: 25 passed.

\- Backend production build: successful.

\- Frontend TypeScript and production build: successful.

\- Frontend security audit: no reported vulnerabilities.

\- Backend security audit: 4 high-severity findings.



Detailed evidence is available in the `docs/release/` directory.



\## 4. Known issues and security considerations



The backend audit reported findings involving:



\- `prisma`

\- `@prisma/config`

\- `deepmerge-ts`

\- `effect`



The audit indicates that the available automatic remediation involves a major Prisma upgrade. No forced upgrade was performed. The current Prisma version remains 6.19.0.



These findings require review and an approved remediation plan before production release approval.



\## 5. Release status



\*\*Status: Release candidate – pending review and approval.\*\*



The following remain outstanding:



\- Review and resolve or formally accept the backend security findings.

\- Complete release documentation and staff guidance.

\- Record and review the demonstration video.

\- Obtain team approval for merging into `main`.

\- Create the `v1.0.0` Git tag only after approval.



\## 6. Evidence



See:



\- `docs/release/backend-test-results.txt`

\- `docs/release/frontend-build-results.txt`

\- `docs/release/backend-security-scan.json`

\- `docs/release/frontend-security-scan.json`

\- `docs/release/SECURITY\_SCAN\_SUMMARY.md`



