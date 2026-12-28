# ERP

Modular ERP (Accounts, HR, Payroll). 
## Run it
Needs Node.js and PostgreSQL. Redis is optional: `docker compose up -d` in `erp`.

`npm run dev` compiles each page the first time you open it, which takes seconds. To judge speed, run `npm run build` then `npm start` in `erp/frontend`.

`backend` and `frontend` install and run on their own.

1. Copy `erp/backend/.env.example` to `erp/backend/.env` and `erp/frontend/.env.example` to `erp/frontend/.env.local`. Database URLs need the password: `postgresql://postgres:PASSWORD@localhost:5432/ERP`.
2. In `erp/backend`: `npm install`, `npm run secrets`, `npm run db:migration`, `npm run dev`.
3. In `erp/frontend`, in a second terminal: `npm install`, `npm run dev`, then open http://localhost:3000.

Tests, in `erp/backend`: `npm run db:migration:test`, then `npm test` (test database only).

Start with [docs/AI_CONTEXT.md](erp/docs/AI_CONTEXT.md). What works and what is missing: [Payroll status](erp/backend/payroll/docs/STATUS.md).
