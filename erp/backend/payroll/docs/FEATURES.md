# Payroll Feature Specification

Source: owner's specification of 2026-12-23 ([Spec] unless tagged). Observed screens and extra fields are in [PRODUCT_MAP.md](PRODUCT_MAP.md).

## Dashboard
Active and total employees; active loans and outstanding amount; advances this month; quick links (Employees, Loans, Advances); active, inactive and terminated counts; system user count; recent employees; recent loans; news and updates (source [Open]).

## Payrolls
Tags: **Seen** = observed in the original FastPayroll ([product map](PRODUCT_MAP.md)); **[not confirmed]** = not verified there; **[suggestion]** = our decision.

**List:** number, month, employee count, earnings, deductions, employer cost, net salaries, status; search by month; filter by status and tax year; export Excel; delete an open payroll.

### Lifecycle
| State | How it is reached | Actions |
|---|---|---|
| Open, Not Calculated | Created, or anything it uses changes | Add Employees, Import Components, Bulk Actions, Calculate Payroll, Delete Payroll (**Seen**) |
| Open, Calculated | Calculate Payroll | The same, plus Remove Calculated Deductions and Approve Payroll **[suggestion]**; which actions the original keeps here is **[not confirmed]** |
| Approved | Approve Payroll | All Payslips, approval time (**Seen**), export journal, Reopen |

- One open payroll per company, one payroll per month. Refusal message: "Another payroll is open, first approve to create new payroll." (**Seen**)
- The description is optional.
- Changing employees, components, attendance, loans, advances or rates removes the calculation from the open payroll, so stale deductions are never shown or approved **[suggestion]**. Removing a single calculated line from a payslip is kept until the next calculation.
- Approval is refused when there are no employees **[suggestion]** (the original appears to allow it), when not calculated, when any net salary is negative, or when a deduction could not be worked out (no tax slabs, no EOBI wage base, no active social security scheme) **[suggestion]**.
- Reopen is offered only for the latest payroll while no other is open; the original seems to hide it while another is open (**[not confirmed]**). Reopening removes that payroll's loan repayments and releases its advances. A loan it had paid off becomes active again; a loan closed by hand stays closed.
- Only open payrolls can be deleted.

### Employees in a payroll
Add Employees lists Active employees of this company whose payroll start date is on or before the period end, who have not left before it, and who are not in the payroll. Nobody is preselected **[suggestion]**. Adding copies the employee's salary components into the payslip; later changes to the payslip never change the employee.

### Bulk Actions
Shared by a payroll (changes its payslips) and the Employees page (changes permanent salaries). Tabs: Add, Update, Delete. Pick a user-managed component (no system components; Basic Salary cannot be deleted), filter by code or name, department and designation, select employees, set units and rate for everyone or per employee, Post. Amount = units x rate, computed by the server. The original's "Deleted" tab is **[not confirmed]** and not built.

### Import Components
Step 1: choose components, department and designation; download the template (in a payroll it lists that payroll's employees). Step 2: drop or browse an .xlsx or .csv file, at most 2 MB and 5,000 rows. A blank cell changes nothing, 0 removes the component (not Basic Salary). Unknown codes or components, bad amounts, employees outside the payroll, repeated employees or columns reject the whole file with row messages.

## Advances
Salary paid early and recovered through payroll. List: employee, reference, amount, dates, status; search by employee or reference. Entry: multiple rows with transaction date, payroll date, bank account, employee, nominal account, amount, reference, description. Each row is its own record. Feeds system component S005.

## Loans
**Cards:** total loans, active loans, active outstanding balance.
**List:** reference, employee code/name, loan date, original amount, monthly deduction, remaining balance, status.
**Actions:** view, edit, add repayment, close, delete, notes.
Already-repaid amount for migrated loans; live balance; payroll repayment history.
Outstanding = loan amount - already repaid - later repayments.

## Unpaid Leaves and Late Arrivals
Filters month, department, designation; import. Entry: payroll month, record date, employee table with unpaid leave days, late arrivals allowed, actual late arrivals.
Only employees without an entry for the month are listed; months that already have a payroll are not offered.
Late deduction = max(0, late arrivals - allowed) x employee's deduction per extra late arrival ([rules](CALCULATION_RULES.md#4-late-arrivals)).
Unpaid leave feeds payroll (day rate [Open]).

## Employees
**List:** code, external code, name, mobile, department, designation, joining date, earnings, status. Search; filters department, designation, status; create; import (Excel/CSV); import components; bulk component add/update/delete. Statuses Active, Inactive, Terminated.
**Entry** is four steps: Personal, Employment, Salary, Tax & Payments. A new employee is saved once, from the last step; an existing one can be saved from any step. Title is one of Mr., Mrs., Ms., Miss, Dr., Prof., Mx. Date of birth cannot be in the future (Pakistan time). The tabs below describe the fields.

**Tab 1 Details.** Required: first name, gender, date of birth, department, designation, joining date, payroll start date, status, net salary nominal account. Optional: external code, title, last name, father/spouse name, CNIC, mobile, email, late arrivals allowed, deduction per extra late arrival (Rs), address, remarks, leaving date (when not Active). Payroll uses payroll start date, not joining date.
**Tab 2 Salary components:** component, type, unit, rate, amount = unit x rate. Base Salary mandatory and not removable. Totals and net pay. Recurring changes apply from the next unfinalised payroll; mid-month join/leave adjustable in draft payrolls.
**Tab 3 Tax:** income tax, EOBI, social security, tax on monthly pay only, NTN, EOBI number, social security number and province, opening tax date, opening taxable salary, opening tax deducted.
**Tab 4 Payment (all optional):** method, bank name, account title, account number/IBAN.

## Payroll Components
**Earnings:** generated code, name, nominal account, included in income tax / social security / EOBI.
**Deductions:** generated code, name, nominal account, type Pre-Tax (reduces taxable income) or Post-Tax (reduces net after tax).
**System (not manually creatable, editable with permission):** S001 Income Tax, S002 Social Security, S003 EOBI, S004 Provident Fund, S005 Advances, S006 Loan Deductions, S007 Net Salary, S008 Unpaid Leaves, S009 Late Deductions.

## Chart of Accounts
Account number, name, is bank, status; search, status filter, export, add nominal. "Link & Sync from Accounts" is shown disabled as a future phase [Rule].
**Defaults:** 1001 Wages & Salaries, 1002 Employer Social Security, 1003 Employer EOBI, 1004 Employer Provident Fund, 1005 Payroll Income Tax, 1006 Payroll Social Security, 1007 Payroll EOBI, 1008 Net Salaries Payable, 1009 Loan Payable, 1010 Salary Advances, 1011 Cash on Hand, 1012 Bank Account, 1013 Provident Fund Payable.

## Departments and Designations
Generated code, name, employee count, status.
**Departments:** Sales, Finance, Operations, HR, Administration.
**Designations:** Manager, Team Lead, Supervisor, Accountant, HR Officer, Admin Officer, Sales Executive, Customer Support Officer, IT Support Officer, Office Assistant.

## Social Security
One scheme per province; the employee's province selects it. Access and Edit only. Fields and rates [Open].

## Printing
Template list with document type, page size, orientation, status; design, edit, activate/deactivate, preview, copy, delete. Settings: name, type, title, page size, orientation, four margins, page numbers, header on every page, footer on last page, footer on every page, default. Designer sections: Style, Header & Footer, Document Header, Summary; text colour, table header colour, font size; preview; PDF.

## E Signature
Name, image (JPG/PNG/WEBP, max 2 MB, content validated), status.

## Business Information
Business name (required), phone, mobile, email, website, branch, five address lines, CNIC, STN, NTN, date format, time zone, logo (JPG/PNG/WEBP, max 1 MB), option to copy details into print templates.

## Logs
When, user, event, record, summary, IP. Filters user, event, record type, date range. Tenant scoped, not modifiable.
