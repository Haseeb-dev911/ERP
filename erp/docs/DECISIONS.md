# Decisions

| # | Date | Decision | Reason |
|---|---|---|---|
| 1 | 2026-12-23 | TypeScript on frontend and backend | Owner's choice; matches PulseFlow |
| 2 | 2026-12-23 | PostgreSQL with Prisma 7 (replaces the earlier Drizzle choice) | Owner's choice |
| 3 | 2026-12-23 | `erp/backend` and `erp/frontend`, each with a folder per module | Owner's structure |
| 4 | 2026-12-23 | Company name unique per owner per module | Owner's rule |
| 5 | 2026-12-23 | Registration creates the account only | Company is module specific |
| 6 | 2026-12-23 | Tenant in the URL; composite FKs and RLS | Defence in depth |
| 7 | 2026-12-23 | Nodemailer for email  | Owner's choice |
| 8 | 2026-12-23 | Standard calculation defaults ([engine](../backend/payroll/docs/CALCULATION_ENGINE.md)) | Owner: "do whatever is standard" |
| 9 | 2026-12-23 | Tax, EOBI, PF and social security rates are entered per company | Owner's rule |
| 10 | 2026-12-23 | Server-side Zod is the only form validator | One source of rules; errors show inline |
| 11 | 2026-12-23 | Pakistan rules as per-company defaults ([rules](../backend/payroll/docs/CALCULATION_RULES.md)) | Owner's instruction |
| 12 | 2026-12-23 | Sign-in needs a verified email | Specification |
| 13 | 2026-12-23 | pdfkit for PDFs, exceljs for spreadsheets; images in the database | Server-side rendering; no public file URLs |
| 14 | 2026-12-23 | Global docs live in `erp/docs/` | Owner's structure |
