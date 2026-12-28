# Architecture

Modular monolith: one Express API, one Next.js app, one PostgreSQL database.

```
Browser -> Next.js (rewrites /api/*) -> Express -> PostgreSQL
                                                -> Redis (optional cache)
```

## Backend layering (from PulseFlow)
routes -> middleware -> controller -> service -> repository -> Prisma

| Layer | Does | Must not |
|---|---|---|
| Route | Path and middleware chain | Contain logic |
| Controller | Read validated input, call service, send envelope | Query the database |
| Service | Business rules, transactions, audit | Know about req/res |
| Repository | Queries, always scoped by companyId | Decide business rules |

Middleware order: helmet, CORS, cookies, body limit, rate limit, origin check, then per module: authenticate (with CSRF), companyContext, `can(permission)`; controllers validate with Zod.

## Module boundaries
- A module imports another module only through an interface that module exports. [Proposed; lint rule not set up]
- A module never reads another module's tables.
- Auth, companies, memberships, permissions, audit, database and errors are shared in `erp/backend/src`.

## Frontend
`app/` holds thin route files. Module screens live in `erp/frontend/<module>/src`. TanStack Query for server state; no frontend repository layer [Proposed]. Rendering, caching, drafts, validation and dialogs are described in the [frontend notes](../frontend/payroll/docs/FRONTEND.md).

## Redis cache
`backend/src/infrastructure/cache/cache.service.ts` is the only code that talks to Redis. PostgreSQL stays the source of truth.

| Cached | Scope | Lifetime |
|---|---|---|
| Departments, designations, accounts, components, social security schemes, print template list | company | 10 min |
| Statutory rates, tax slabs (per tax year) | company | 1 hour |
| Company list | user | 10 min |

Not cached: employees, payroll runs, dashboard, business information, signatures, sessions or anything used to authenticate.

- **Keys:** `erp:<NODE_ENV>:<epoch>:<scope>:<version>:<key>`, where scope is `company:<id>` or `user:<id>`. Ownership is checked before the cache is read.
- **Invalidation:** every write under a company bumps that company's version before the response is sent (`middleware/invalidate-cache.ts`); creating a company bumps the user's. Old entries expire by TTL.
- **Failure:** with no `REDIS_URL`, or Redis down or slower than 500 ms, reads go to the database. After a reconnect the epoch is bumped, so nothing cached before the outage is served.
- **Limit:** with several API instances, if only one loses Redis, the others can serve its writes' old values until it reconnects or the TTL ends.
- Changes made directly in the database appear after the TTL.

### Setup
On Windows, install [Memurai](https://www.memurai.com/) (Redis-compatible, runs as a service on port 6379). Elsewhere, install Redis. Then set `REDIS_URL=redis://127.0.0.1:6379` in `backend/.env` and restart the API. A hosted server takes `rediss://USER:PASSWORD@HOST:PORT`.
