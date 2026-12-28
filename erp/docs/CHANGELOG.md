# Changelog

## 2026-12-23
- Added documentation foundation, `.gitignore` and env templates. No application code.
- Mapped the FastPayroll screens into the Payroll `PRODUCT_MAP.md`.
- Built the platform (auth, companies, tenancy) and the core of Payroll, backend and UI, with Prisma.
- Added email verification, password reset, users and roles, payslip designer and PDFs, e-signatures, business information, imports, exports, bulk changes, record editing and Pakistan calculation rules.

- PulseFlow-style authentication and roles; emails carry a 6-digit code; new light and dark interface.
- Removed users, roles, permissions and invitations. One owner account has full access.

## 2026-12-24
- Reopened registration for any number of customers and removed `SINGLE_USER`.
- Database-enforced email normalisation; account ids on advances and loans are checked against the company.
- Sign-up link always shown; sign-out clears all cached data.
- Field errors under inputs, required-field marks, form drafts, four-step employee form, title list, no future birth dates.
- Optional Redis cache; client query cache keyed by user and company.
- Late deduction is no longer capped at 3% of earnings.
- Fixed: blank salary row blocking save, duplicate-key warnings, dialogs trapped inside the page.
- Payroll detail page rebuilt; Bulk Actions and component import dialogs; browser dialogs replaced; approval rules tightened; one open payroll enforced by the database (run `npm run db:migration`).
## 2026-12-29
- Payroll calculate, add-employees, clear and list run far fewer queries; results unchanged.
- Fixed the pg "client is already executing a query" warning.
- Request logging with request IDs; more accurate error statuses; `pino` removed.
- Faster page navigation; large screens split; Docker Compose file for Redis.
