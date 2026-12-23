# ERP

Modular ERP (Accounts, HR, Payroll). **Payroll is the only module built.** HR and Accounts have no code.

## Run it
Needs Node.js and PostgreSQL.

1. `npm install`
2. Copy `erp/backend/.env.example` to `erp/backend/.env` and `erp/frontend/.env.example` to `erp/frontend/.env.local`. Database URLs need the password: `postgresql://postgres:PASSWORD@localhost:5432/ERP`.
3. `npm run secrets` (fills empty JWT and CSRF secrets)
4. `npm run db:migration`
5. `npm run dev`, then open http://localhost:3000

Tests: `npm run db:migration:test`, then `npm test` (uses the test database only).

Start with [docs/AI_CONTEXT.md](erp/docs/AI_CONTEXT.md). What works and what is missing: [Payroll status](erp/backend/payroll/docs/STATUS.md).
