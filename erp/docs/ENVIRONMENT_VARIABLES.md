# Environment Variables

Templates: `erp/backend/.env.example` (copy to `.env`) and `erp/frontend/.env.example` (copy to `.env.local`). Real files are gitignored.

| Variable | Required | Purpose |
|---|---|---|
| DATABASE_URL | yes | API connection |
| JWT_ACCESS_SECRET, CSRF_SECRET | yes (32+ chars) | Signing; `npm run secrets` fills them |
| NODE_ENV, PORT, FRONTEND_URL, JWT_ACCESS_EXPIRES_IN | no | Defaults: development, 5000, http://localhost:3000, 15m |
| DATABASE_MIGRATION_URL | no | Migrations; falls back to DATABASE_URL |
| TEST_DATABASE_URL or TEST_DATABASE_APP_URL | tests | Disposable test database |
| API_REQUEST_LOGGING | no | `true` or `false`; one terminal line per request. Blank = on only when `NODE_ENV=development`. Set `NODE_ENV=production` in production |
| REDIS_URL | no | Lookup-list cache; blank runs without it ([setup](ARCHITECTURE.md#redis-cache)) |
| TEST_REDIS_URL | no | Cache tests; default redis://127.0.0.1:6379/15. They are skipped if it is unreachable |
| BACKEND_URL (frontend, server only) | no | `/api` rewrite target, default http://localhost:5000 |
| SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, EMAIL_FROM | for email | Verification and reset. Without SMTP_HOST, development prints the message to the console |
| STORAGE_*, CLOUDINARY_* | not read | Images are stored in the database |

Set `NODE_ENV=production` in production so cookies are `Secure`.

Also read: `REFRESH_TOKEN_TTL` (default `7d`) and `RATE_LIMIT_AUTH_MAX` (default 30 auth attempts per IP per 15 minutes).

