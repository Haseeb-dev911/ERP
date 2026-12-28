# Security

No business data is reachable without authentication and authorization.

The table is the target. Not built yet: a frontend CSP, log redaction with Pino, audit of logins, and `npm audit` in CI.

| Threat | Control |
|---|---|
| Broken access control, IDOR, cross-tenant | Permission middleware, scoped repositories, composite FKs, RLS, tests |
| SQL injection | Prisma parameterized queries; no string-built SQL; sort fields allowlisted |
| Mass assignment | Zod `.strict()`; `companyId` and status never taken from the body |
| XSS | React escaping; no raw HTML; templates take structured settings, not HTML; CSP |
| CSRF | Session-bound token, SameSite=Lax, origin allowlist |
| Session theft | HTTP-only Secure cookies, rotation, reuse detection, revocation |
| Brute force, stuffing | Per-IP and per-account limits, lockout |
| Rate limit bypass | No bypass header; `trust proxy` set to the real hop count |
| Uploads | Size cap, type allowlist, magic-byte check, random names, no SVG, served with authorization |
| Spreadsheet import/export | Row and size limits; neutralize cells starting with = + - @ |
| Data leakage | Generic 5xx messages, log redaction (passwords, tokens, CNIC, bank details) |
| Secrets | Validated env, fail at start when missing, no defaults in production, gitignored |
| Dependencies | `npm audit` in CI |

Audit: logins, permission and user changes, payroll approve/reopen/delete, salary and bank detail changes, exports. `audit_logs` is append-only: `erp_app` has no UPDATE or DELETE on it.

Do not repeat from PulseFlow: 6-character passwords, a rate-limit bypass header active outside production, required but unused secrets.

## Data held outside the database
- **Form drafts** (may include CNIC, bank and salary figures): IndexedDB in the user's browser, AES-GCM with a non-extractable key, scoped by user, company, form and record, deleted after 7 days, on successful save or on discard. Forms with a password are never saved. Signing out does not delete them; they are only read back for the same user. This keeps figures out of plain sight on the device and does not protect against script running inside the app.
- **Redis:** holds lookup lists, including the chart of accounts. It holds no employee records, sessions or credentials. Keep it off public networks, and use a password and TLS (`rediss://`) when it is not on the same machine.
