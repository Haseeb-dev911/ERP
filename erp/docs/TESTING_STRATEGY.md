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

Now: engine unit tests and API suites (lifecycle, accounts, roles, IP restriction, imports, documents, cross-company) in `erp/backend/payroll/tests`, run against the test database. `improvements.test.ts` covers validation messages, saving salary components, late deductions and the cache (hit, invalidation, company isolation, Redis down, reconnect). `lifecycle.test.ts` covers the payroll lifecycle, eligibility, bulk changes, imports, approval, reopening and company isolation. Lockout, token reuse and frontend tests are not written. There is no CI or lint setup.

## Commands
| Where | Command | Checks |
|---|---|---|
| backend | `npm test` | All suites, against the test database |
| backend | `npm run typecheck` | Types |
| frontend | `npm run typecheck` | Types |
| frontend | `npm run build` | Production build |

Known problem: on Windows the test run occasionally ends with a silent worker crash (exit 3221226505). The cause is not known.

Planned CI: install, lint, typecheck, test with a PostgreSQL service, build, audit.
A module is done only when its tests, security checks and docs are.
