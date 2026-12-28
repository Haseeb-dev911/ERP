# Payroll Status

## Built
- Accounts: register, email verification, password reset, sign in.
- Open registration; each user owns any number of companies, isolated from everyone else's. No team members or roles yet.
- Dashboard, departments, designations, chart of accounts, salary components.
- Employees: form, filters, Excel/CSV import, export, component import and bulk changes.
- Advances, loans, unpaid leaves and late arrivals: create, edit, delete; attendance import.
- Payroll: create, employees, adjustments, bulk and import, calculate, approve, reopen.
- Documents: payslip designer, payslip PDF (one or all), e-signatures, business information and logo.
- Exports: payroll list and register (Excel), journal (CSV), employees, accounts.
- Audit logs with filters.
- Payroll detail page, Add Employees, Bulk Actions, two-step component import, confirmation dialogs.
- Field-level validation, encrypted form drafts, four-step employee form.
- Optional Redis cache and per-company client cache.

## Not built or limited
- Dashboard "news and updates" (no source was specified).
- Link & Sync with the Accounts module (disabled by design).
- Payslips are not emailed to employees.
- PDFs use a Latin font, so Urdu text does not print.
- Late arrivals are counted from the monthly attendance entry; there is no daily attendance.
- The 3% limit on fines is warned about, not enforced.
- Lists are filtered and paged in the browser, not on the server (audit logs excepted).
- See [CALCULATION_RULES.md](CALCULATION_RULES.md) for what is not calculated.

## Checked
the automated tests against `ERP_test`, and a browser run through the features above with email printed to the console. Real email delivery was not exercised; only the SMTP login was verified.

2026-12-24: browser runs on the changed forms, employee steps, drafts, dialogs and company switching. Not exercised in a browser: Excel imports with real files, resending the verification code, changing the password, bulk and import inside a payroll, signing out everywhere, a server error on an earlier employee step.
- No roles or permissions: the company owner can do everything.
- The Bulk Actions "Deleted" tab is not built (behaviour not confirmed).
