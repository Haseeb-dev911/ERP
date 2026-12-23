# Testing Strategy

Vitest and Supertest (as PulseFlow). Integration tests run against real PostgreSQL (`erp_test`), never a mock or SQLite.

| Level | Covers |
|---|---|
| Unit | Calculation engine, permission resolution, validators |
| Integration | Each endpoint: success, validation, conflict, transactions |
| Authorization | Every route: 401 unauthenticated, 403 without permission |
| Tenant isolation | Every resource: company A cannot read, change or reference company B; RLS tested as erp_app |
| Security | CSRF, token reuse, lockout, upload spoofing, mass assignment |
| Frontend | Form and table interactions (Testing Library) |

Now: engine unit tests and API suites (lifecycle, accounts, roles, IP restriction, imports, documents, cross-company) in `erp/backend/payroll/tests`, run against the test database. Lockout, token reuse and frontend tests are not written. There is no CI or lint setup.

Planned CI: install, lint, typecheck, test with a PostgreSQL service, build, audit.
A module is done only when its tests, security checks and docs are.
