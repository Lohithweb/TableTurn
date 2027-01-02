# TableTurn – Week 4 Security Scan

Date: 2 January 2027

## Backend

Tool: npm audit
Prisma version: 6.19.0

Results:
- Critical: 0
- High: 4
- Moderate: 0
- Low: 0

Affected packages:
- prisma
- @prisma/config
- deepmerge-ts
- effect

The npm audit report identifies Prisma 8.0.2
as the available automatic fix, requiring a major
version upgrade.

No forced dependency upgrade was performed.
The existing Prisma version remains 6.19.0.

Detailed evidence: backend-security-scan.json

## Frontend

Tool: npm audit

Exit code: 0

Detailed evidence: frontend-security-scan.json

## Release assessment

Backend security findings require review and
an approved dependency remediation plan.

The scan results are recorded without concealing
or suppressing vulnerabilities.
