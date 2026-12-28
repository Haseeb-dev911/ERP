# Payroll API

Prefix `/api/v1/payroll/companies/:companyId`. All routes need a session; writes need `x-csrf-token`.

| Resource | Endpoints |
|---|---|
| /dashboard, /logs | GET |
| /departments, /designations | GET, POST, PATCH /:id, DELETE /:id |
| /accounts, /components | GET, POST, PATCH /:id |
| /employees | GET, POST, GET /:id, PUT /:id, DELETE /:id |
| /rates | GET+PUT /statutory, /tax-slabs?taxYear=, /social-security |
| /loans | GET, POST, POST /:id/repayments, POST /:id/close, DELETE /:id |
| /advances, /leaves | GET, POST (batch), DELETE /:id |
| /runs | GET, POST, GET /:id, DELETE /:id, GET /:id/eligible, POST /:id/employees, DELETE /:id/payslips/:payslipId, POST /:id/payslips/:payslipId/lines, PATCH+DELETE /:id/lines/:lineId, POST /:id/calculate, /approve, /reopen, GET /:id/journal (CSV) |

| /business | GET, PUT; GET+PUT+DELETE /logo |
| /signatures | GET, POST, PATCH /:id, DELETE /:id, GET /:id/image |
| /print-templates | GET, GET /defaults, GET /:id, POST, POST /preview, PUT /:id, POST /:id/copy, DELETE /:id |
| PDF | GET /runs/:id/pdf, /runs/:id/payslips/:payslipId/pdf |
| Imports | GET /employees/import/template, POST /employees/import, GET /employees/components/template, POST /employees/components/import, GET /leaves/import/template, POST /leaves/import, POST /runs/:id/components/import |
| Bulk | POST /employees/components/bulk, /runs/:id/components/bulk |
| Exports | GET /employees/export, /accounts/export, /runs/export, /runs/:id/export |

Also PUT /loans/:id, /advances/:id, /leaves/:id and POST /rates/pakistan-defaults.

Shared: `/api/v1/auth/{csrf,signup,verify-email,resend-verification,login,forgot-password,reset-password,refresh,logout,logout-all,change-password,me}`, `GET+POST /api/v1/companies`.

Lookup lists may come from the [cache](../../../docs/ARCHITECTURE.md#redis-cache); any write to the company refreshes them. `GET /employees` does not include salary components; `GET /employees/:id` does. Employee `title` must be one of Mr., Mrs., Ms., Miss, Dr., Prof., Mx. Validation errors follow the [API conventions](../../../docs/API_CONVENTIONS.md).

## Payroll processing
All under the company prefix; every one checks company ownership, and writes require an open payroll (except reopen).

| Endpoint | Purpose |
|---|---|
| DELETE /runs/:id/calculation | Remove calculated deductions |
| GET /runs/:id/components/template?componentIds=&departmentId=&designationId= | Import template for this payroll |
| POST /runs/:id/components/bulk, /employees/components/bulk | `{action, componentId, employeeIds, unit?, rate?, values?: {employeeId: {unit, rate}}}` |
| GET /employees/components/holders?componentId= | Who has a component, with unit and rate |

`GET /runs/:id` also returns `canReopen`.

## Data and transactions
`payroll_runs` 1-n `payroll_payslips` (one per employee) 1-n `payroll_payslip_lines`. Lines with a code starting `S` are calculated; the others were entered or copied from the employee. A payslip keeps a snapshot of the employee's name, department, designation and payment details.

Each operation runs in one database transaction with row-level security. Calculate, approve, reopen and edits lock the payroll row. Unique indexes: company + month, company + number, company + open payroll (migration `0006_one_open_payroll`), payroll + employee.

Recorded in the activity log: create, add and remove employees, component changes and imports, calculate, remove calculated deductions, approve, reopen, journal export, delete.
