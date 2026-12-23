# Payroll Frontend

Route files in `src/app/payroll/` are thin; screens are in `payroll/src/screens/`.

Routes under `/payroll/[companyId]`: dashboard (index), `payrolls`, `payrolls/[runId]`, `advances`, `loans`, `leaves`, `employees`, `employees/[employeeId]` (`new` creates), `components`, `accounts`, `departments`, `designations`, `rates`, `social-security`, `logs`, `users`, `roles`, `business`, `signatures`, `printing`, `printing/[templateId]`. `/payroll` is the company picker.

- `/api/*` is rewritten to the backend, so cookies stay first-party.
- `lib/api.ts` adds the CSRF header and refreshes the session once, one at a time across tabs (a reused refresh token revokes the session).
- The server computes all money; the UI only formats it.
- Light and dark follow the system setting.

Account pages: `login`, `register`, `verify-email`, `forgot-password`, `reset-password`, `accept-invite`.
Navigation and buttons are hidden without the permission; the server still checks every request.
