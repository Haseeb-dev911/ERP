# Database Architecture

PostgreSQL with Prisma. Schema: `erp/backend/prisma/schema/`. Committed migrations: `erp/backend/prisma/migrations/`. The client is generated into `src/generated/` (not committed).

- `npm run db:migration` applies migrations to `DATABASE_MIGRATION_URL`, or `DATABASE_URL` if that is empty.
- `npm run db:migration:test` applies them to `TEST_DATABASE_URL`, or `TEST_DATABASE_APP_URL`.

## Conventions
- Column names are camelCase; payroll tables are prefixed `payroll_`; ids are UUIDs.
- Money `numeric(14,2)`; units and rates `numeric(14,4)`; sent as strings, computed with decimal.js. Never JavaScript numbers. [Rule]
- Business dates are `date`; timestamps `timestamptz`.

## Tenant isolation
- Every tenant table has `companyId`; parents have `unique (companyId, id)` and children use composite foreign keys, so a cross-company reference cannot be stored.
- Tenant work runs through `withTenant()`: one transaction that sets `app.company_id` and switches to the restricted role `erp_app`, so row-level security applies even if the connection user is a superuser.
- `audit_logs` is append-only for `erp_app`.

Hand-written SQL at the end of the first migration creates the role, the policies and the one-open-payroll index. Keep it if the migration is ever regenerated.

Tables: [Payroll data models](../backend/payroll/docs/DATA_MODELS.md).
