# Architecture

Modular monolith: one Express API, one Next.js app, one PostgreSQL database.

```
Browser -> Next.js (rewrites /api/*) -> Express -> PostgreSQL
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
`app/` holds thin route files. Module screens live in `erp/frontend/<module>/src`. TanStack Query for server state; no frontend repository layer [Proposed].
