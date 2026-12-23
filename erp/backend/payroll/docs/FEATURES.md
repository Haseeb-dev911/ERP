# Payroll Feature Specification

Source: owner's specification of 2026-12-23 ([Spec] unless tagged). Observed screens and extra fields are in [PRODUCT_MAP.md](PRODUCT_MAP.md).

## Dashboard
Active and total employees; active loans and outstanding amount; advances this month; quick links (Employees, Loans, Advances); active, inactive and terminated counts; system user count; recent employees; recent loans; news and updates (source [Open]).

## Payrolls
**List:** payroll ID, period from/to, tax year, employee count, status, total earnings, total deductions, employer costs, net salaries.
**Actions:** search by month; filter by status and tax year; export Excel; export journal (approved only); delete an open payroll.
**Statuses:** Open, Approved.
**Rules:** one open payroll per company; approve it before creating another; approved can be reopened and approved again; only active, eligible, not-yet-included employees can be added, with search and department filter; import components; bulk add/update/delete of components; calculated deductions removable before approval; All Payslips on approved payrolls.
**Detail:** period dates, tax year, employee count, calculation status, description, earnings, deductions, employer contributions, net salaries.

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
Late deduction = max(0, late arrivals - allowed) x employee's late-arrival rate.
Unpaid leave feeds payroll (day rate [Open]).

## Employees
**List:** code, external code, name, mobile, department, designation, joining date, earnings, status. Search; filters department, designation, status; create; import (Excel/CSV); import components; bulk component add/update/delete. Statuses Active, Inactive, Terminated.
**Tab 1 Details.** Required: first name, gender, date of birth, department, designation, joining date, payroll start date, status, net salary nominal account. Optional: external code, title, last name, father/spouse name, CNIC, mobile, email, late arrivals allowed, late deduction rate, address, remarks, leaving date (when not Active). Payroll uses payroll start date, not joining date.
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

## Users
Full name, email, mobile, user type Admin/User, role, IP restriction. List adds status and created date.

## Roles
See [PERMISSIONS.md](PERMISSIONS.md).

## Business Information
Business name (required), phone, mobile, email, website, branch, five address lines, CNIC, STN, NTN, date format, time zone, logo (JPG/PNG/WEBP, max 1 MB), option to copy details into print templates.

## Logs
When, user, event, record, summary, IP. Filters user, event, record type, date range. Tenant scoped, not modifiable.
