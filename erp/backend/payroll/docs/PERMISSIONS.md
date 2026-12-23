# Payroll Permissions

Key format `payroll.<resource>.<action>`, enforced in the backend.

| Resource | Actions |
|---|---|
| calculation | access, view, add, edit, approve, delete, export, print, bulk_update |
| advances | access, add, edit, view, delete |
| loans | access, add, view, delete, close, repayment, edit |
| leaves | access, add, edit, delete, import |
| employees | access, view, add, edit, delete, bulk, import |
| components_earnings, components_deductions | access, add, edit |
| components_system | access, edit |
| accounts | access, add, edit, export, link |
| departments, designations | access, add, edit, delete |
| social_security | access, edit |
| printing | access, add, edit, delete, design, preview |
| signature | access, add, edit, delete |
| logs | access |

## Added beyond the specification
`calculation.reopen`, `rates`, `business`, `users`, `roles`. Admins hold everything. A user cannot grant or manage more than they hold; the company owner cannot be changed or removed.

Reading a list used by another screen's dropdowns (departments, accounts, employee names) is allowed to holders of that screen's permission.
