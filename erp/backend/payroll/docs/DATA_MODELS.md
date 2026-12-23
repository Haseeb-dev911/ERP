# Payroll Data Models

Source of truth: `erp/backend/prisma/schema/payroll.prisma` (shared tables in `platform.prisma`). Every table has `companyId`.

Departments, designations, accounts, components, employees, employee components, tax slabs, statutory setting, social security schemes, advances, loans, loan repayments, leave entries (one per employee per month), payroll runs (one per month, one Open), payslips, payslip lines.

- Loan balance is derived from repayments.
- A payslip keeps a snapshot of the employee and copies of component names and amounts.
- Approved payslips change only by reopening the payroll.
