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
| 15 | 2026-12-24 | Authentication and authorization follow PulseFlow ([details](AUTHENTICATION.md)); replaces argon2 with bcrypt, 6-character passwords, stateless access tokens | Owner's instruction |
| 16 | 2026-12-24 | No root workspace: backend and frontend install and run on their own | Root package files were removed |
| 17 | 2026-12-24 | One owner is the only user; roles, permissions, invitations and IP restriction removed. Replaces the role part of decision 15 | Owner's instruction |
| 18 | 2026-12-24 | Commercial multi-tenant SaaS: open registration, each user owns many companies in one shared database scoped by company id. Replaces the single-user part of decision 17 | Owner's instruction |
| 19 | 2026-12-24 | Redis caches lookup lists only, optional, invalidated by a version number per company | Database stays the source of truth; an outage must not break the app |
| 20 | 2026-12-24 | Pages stay server wrappers around client screens; no server-side data fetching or hydration | Sessions use short access cookies with rotating refresh tokens, which server components cannot safely refresh |
| 21 | 2026-12-24 | Form drafts in IndexedDB, encrypted, 7 days; no optimistic updates | Drafts hold sensitive figures; money must show what the server computed |
| 22 | 2026-12-24 | Late deduction is the full rate for every extra late; above 3% of earnings it warns instead of being capped | Owner's stated formula. The Payment of Wages Act limit on fines (s.8) is now the user's to check |
| 23 | 2026-12-24 | Approval needs employees, a current calculation, no negative net and no uncalculated deduction | Stricter than FastPayroll, which appears to approve an empty payroll |
| 24 | 2026-12-24 | Any change to a payroll's inputs removes its calculated lines | Totals never mix entered amounts with outdated deductions |
| 25 | 2026-12-30 | HR Dashboard built on the owner's instruction. It uses payroll's employees and runs payroll on them; there is no second payroll | Owner's specification |
| 26 | 2026-12-30 | Sign-in lands on a module chooser. An HR company is separate from payroll companies; the payroll API also accepts an HR company from its owner | Owner: each module starts with its own company and no data |
| 27 | 2026-12-30 | Roles and permission checks return for HR only; invitations come in a later phase. Replaces decision 17 for HR | Owner's choice |
| 28 | 2026-12-30 | An employee can be added from a name. Seven payroll columns became optional; payroll runs skip incomplete employees and list them | Owner's choice ("name first") |
| 29 | 2026-12-31 | Public sign-up stays open. A user can belong to many companies with a different role in each (Owner, HR, Manager, Employee); owners invite by email. Invitations, deferred in decision 27, are built | Owner's instruction |
| 30 | 2026-12-31 | HR rules FastHR could not settle: "Nearest Half" rounds up; termination pro rata counts from the joining date if later; the policy break is taken off the day's total; unused leave carries forward up to the cap and expires ([details](HR_BUSINESS_LOGIC.md)) | Owner's choice |
