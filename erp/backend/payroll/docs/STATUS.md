# Payroll Status

## Built
- Accounts: register, email verification, password reset, sign in.
- Companies, users and invitations, roles and permissions, IP restriction.
- Dashboard, departments, designations, chart of accounts, salary components.
- Employees: form, filters, Excel/CSV import, export, component import and bulk changes.
- Advances, loans, unpaid leaves and late arrivals: create, edit, delete; attendance import.
- Payroll: create, employees, adjustments, bulk and import, calculate, approve, reopen.
- Documents: payslip designer, payslip PDF (one or all), e-signatures, business information and logo.
- Exports: payroll list and register (Excel), journal (CSV), employees, accounts.
- Audit logs with filters.

## Not built or limited
- Dashboard "news and updates" (no source was specified).
- Link & Sync with the Accounts module (disabled by design).
- Payslips are not emailed to employees.
- PDFs use a Latin font, so Urdu text does not print.
- Lists are filtered and paged in the browser, not on the server (audit logs excepted).
- A limited user sees navigation for components even without a components permission.
- See [CALCULATION_RULES.md](CALCULATION_RULES.md) for what is not calculated.

## Checked
27 automated tests against `ERP_test`, and a browser run through the features above with email printed to the console. Real email delivery was not exercised; only the SMTP login was verified.
