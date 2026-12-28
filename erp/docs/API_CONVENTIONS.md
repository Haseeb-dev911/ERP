# API Conventions

Base `/api/v1`. Module routes: `/api/v1/payroll/companies/:companyId/<resource>`.

## Envelopes (from PulseFlow)
```json
{ "success": true, "message": "...", "data": {}, "meta": { "page": 1, "limit": 20, "total": 0, "totalPages": 0 } }
{ "success": false, "message": "...", "code": "VALIDATION_ERROR", "errors": [{ "field": "name", "message": "..." }] }
```

- GET list/read, POST create and actions (`POST /runs/:id/approve`), PATCH update, DELETE.
- Status: 200, 201, 400, 401, 403, 404, 409, 413, 429, 500.
- Lists currently return everything except audit logs (`page`). Planned: `page`, `limit` (default 20, max 100), `search`, `sort`, `order`, resource filters.
- One message per field. `field` is the path into the body (`firstName`, `components.1.rate`), so a form can show it under the input. A duplicate value (409) and a reference to another company's record name the field too.
- Money entered for late rates, loans and advances takes at most 2 decimals.
- Money and decimals are strings. Dates are `YYYY-MM-DD`; timestamps ISO-8601 UTC.
- Validate params, query and body with strict Zod schemas. Express 5: never assign `req.query`.
- Operations that could duplicate financial records take an `Idempotency-Key` header. [Proposed]
## Request IDs and errors
Every response carries `X-Request-Id`; the same id is on the `[API]` and `[ERROR]` terminal lines. Besides validation and permission errors: 413 `PAYLOAD_TOO_LARGE`, 409 on a write conflict, 503 `SERVICE_UNAVAILABLE` when the database cannot be reached. Logs never contain bodies, query strings, cookies or headers.
