# HR database design

Same PostgreSQL database, Prisma 7 and migration runner as the rest of the ERP.

- Schema: [hr.prisma](../backend/prisma/schema/hr.prisma), and the shared employee in
  [payroll.prisma](../backend/prisma/schema/payroll.prisma)
- Migrations, in order. All only add to the schema, except where stated:

| Migration | Adds |
|---|---|
| [0007_hr](../backend/prisma/migrations/0007_hr/migration.sql) | The HR tables; seven employee columns become nullable |
| [0008_hr_access](../backend/prisma/migrations/0008_hr_access/migration.sql) | A dashboard on roles and members (their unique keys change), `hr_invitations`, `hr_manager_scopes`, `rate_counters`, one login per employee; adds default Manager and Employee roles and gives existing HR roles the new `salary.view` |
| [0009_hr_leave_ledger](../backend/prisma/migrations/0009_hr_leave_ledger/migration.sql) | Kind, balance before and expiry on leave adjustments; one posted entry per calculated kind |
| [0010_hr_location_employees](../backend/prisma/migrations/0010_hr_location_employees/migration.sql) | Employees on a location |
| [0011_hr_notifications](../backend/prisma/migrations/0011_hr_notifications/migration.sql) | `hr_notifications` |
| [0012_hr_print_templates](../backend/prisma/migrations/0012_hr_print_templates/migration.sql) | `hr_print_templates` |

## Principles

| Principle | How |
|---|---|
| One employee record | HR tables point at `payroll_employees`. HR-only facts are in `hr_employees` (one to one). No employee data is copied |
| Every row belongs to one company | `companyId` on every `hr_*` table |
| No cross-company references | Foreign keys are composite, `(companyId, …)`, so a row cannot point into another company |
| Isolation in the database | Row-level security `tenant_isolation` on every `hr_*` table. Tenant work runs in a transaction as the restricted role `erp_app` |
| Money | `DECIMAL(14,2)`. Days `DECIMAL(6,2)`. Time worked in whole minutes |
| Dates and instants | Calendar dates are `DATE`; instants are `TIMESTAMPTZ`; the company's time zone decides the day |

## Change to a shared table

`payroll_employees`: `gender`, `dateOfBirth`, `departmentId`, `designationId`,
`netSalaryAccountId`, `joiningDate` and `payrollStartDate` became **nullable**, so HR can add an
employee from a name. No column was removed, renamed or retyped, and existing rows keep their
values.

Effect on payroll: a run only includes employees that have all of department, designation, net
salary account, joining date, payroll start date and basic salary (`E001`). See
[readiness.ts](../backend/payroll/src/modules/runs/readiness.ts).

Rolling back means restoring `NOT NULL`, which fails while any incomplete employee exists.

## Tables

| Table | Holds | Keys and rules |
|---|---|---|
| `hr_list_values` | The predefined lists (team, group, calendar, kudos type and so on) | Unique name and code per list |
| `hr_employees` | Preferred and middle name, team, location, contract, probation, notice, personal details (JSON), assigned policies, the linked login | PK `(companyId, employeeId)`; one employee per user per company; cascades with the employee |
| `hr_approvers` | Leave and expense approvers | PK employee + approver + kind |
| `hr_employee_records` | Rows of the list tabs; `kind` + validated JSON `data` | `parentId` must be a record of the same employee |
| `hr_files` | Attachments and profile photos (bytes), by `ownerType` + `ownerId` | No foreign key to the owner; the owner's deletion removes them in code |
| `hr_work_policies` | Shift type, late-mark minutes, seven days (JSON) | Unique name |
| `hr_leave_policies` | Category, allowance, count basis, flags, extra rules (JSON) | Unique name and policy code |
| `hr_holidays` | Holidays of a calendar | |
| `hr_leave_periods` | Leave years: OPEN, ACTIVE, FINISHED | Unique start date; **one ACTIVE per company** (partial unique index) |
| `hr_leaves` | Requests, units, status, decision | Indexed by employee and date, status, date range |
| `hr_leave_adjustments` | Signed days per category and period, with kind, balance before and expiry | One entry per employee, period, category and calculated kind |
| `hr_toil` | Days earned, status, expiry | Leaves of type TOIL point at it |
| `hr_overtime` | Requested and approved minutes, separately | |
| `hr_attendance` | Shifts: in, out, who, source, late minutes | **One open shift per employee** (partial unique index) |
| `hr_locations` | Attendance locations and the employees who use them | |
| `hr_expense_types`, `hr_expense_tags` | Expense setup | A tag belongs to one type |
| `hr_expenses` | Amount, tax, claim | Tag must be of the chosen type (composite FK) |
| `hr_expense_claims` | Claimant, manager, status | |
| `hr_kudos` | Recognition | |
| `hr_documents`, `hr_document_reads` | Company documents and who read them | One read row per user |
| `hr_settings` | One JSON row per company | Time zone, leave types, attendance rules, notification texts, content and report settings |
| `hr_dashboard_layouts` | Saved dashboards per user | Unique name per user |
| `hr_roles`, `hr_members` | Permissions and who holds them | A role belongs to one dashboard; a user has one role per dashboard per company |
| `hr_invitations` | Pending, accepted and revoked invitations | Only the token's hash is stored; unique; expires |
| `hr_manager_scopes` | Employees, teams and groups a manager is given besides their approver links | Composite foreign keys |
| `hr_notifications` | In-app notifications | Unique per user and event |
| `hr_print_templates` | Print layouts (JSON) | Unique name per document |
| `rate_counters` | Daily email counts; addresses only as hashes | Not tenant data, no personal data |

Departments and job titles are the payroll `departments` and `designations` tables. Audit entries go
to the existing `audit_logs` table, which the application role cannot update or delete.

## Deleting

Deleting an employee is refused when payroll or HR history exists. Without history, the employee's
HR rows cascade, and the service removes their attachments first.

## Concurrency

| Check-then-write | Protection |
|---|---|
| Leave balance, overlap, TOIL balance, claims, shifts, records | Transaction with the employee row locked (`SELECT … FOR UPDATE`) |
| Unique Ref No. and work email, file count | Transaction-level advisory lock on the company |
| Claim status changes | Conditional update on the current status |
| Open shift, active period | Partial unique indexes |
