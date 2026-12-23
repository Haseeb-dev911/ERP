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

| /me, /permissions | GET |
| /users, /roles | users: GET, POST, PATCH /:id, DELETE /:id, POST /:id/invite; roles: GET, POST, PUT /:id, DELETE /:id |
| /business | GET, PUT; GET+PUT+DELETE /logo |
| /signatures | GET, POST, PATCH /:id, DELETE /:id, GET /:id/image |
| /print-templates | GET, GET /defaults, GET /:id, POST, POST /preview, PUT /:id, POST /:id/copy, DELETE /:id |
| PDF | GET /runs/:id/pdf, /runs/:id/payslips/:payslipId/pdf |
| Imports | GET /employees/import/template, POST /employees/import, GET /employees/components/template, POST /employees/components/import, GET /leaves/import/template, POST /leaves/import, POST /runs/:id/components/import |
| Bulk | POST /employees/components/bulk, /runs/:id/components/bulk |
| Exports | GET /employees/export, /accounts/export, /runs/export, /runs/:id/export |

Also PUT /loans/:id, /advances/:id, /leaves/:id and POST /rates/pakistan-defaults.

Shared: `/api/v1/auth/{register,verify-email,resend-verification,login,forgot-password,reset-password,accept-invite,refresh,logout,me}`, `GET+POST /api/v1/companies`.
