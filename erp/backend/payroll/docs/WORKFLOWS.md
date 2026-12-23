# Workflows

Setup: company -> rates -> departments, designations -> accounts -> components -> employees.

Payroll: create -> add employees -> adjust components -> calculate -> review -> approve -> payslips, journal export.

| Transition | Rule |
|---|---|
| create | Refused if a payroll is Open or the month already has one |
| calculate | Rebuilds calculated lines, so manually removed ones return; repeatable |
| approve | Needs a calculation; records loan repayments and advance recoveries |
| reopen | Latest payroll only, with no other Open; reverses those records |
| delete | Open payrolls only |

Calculate, approve and reopen lock the payroll row. Attendance must be recorded before the month's payroll is created.

Changing rates, loans or advances after calculating does not flag the payroll: calculate again before approving.
