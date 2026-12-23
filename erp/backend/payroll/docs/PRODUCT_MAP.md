# FastPayroll Product Map (observed)

Observed 2026-12-23 in a trial company, read-only. Everything here is **original product behaviour**, not our design. Items marked *(inferred)* were not seen directly.

## Shell
- Entry: FastAccounts login -> app hub -> Payroll -> company list (create company asks only for a business name; creator becomes admin).
- Header: collapse sidebar, company switcher, light/dark toggle, user menu. Breadcrumbs and back button on pages.
- Sidebar: Overview (Dashboard); Transactions (Payrolls, Advances, Loans, Unpaid Leaves); People (Employees); Masters (Payroll Components, Chart of Accounts, Departments, Designations, Social Security); Administration (Printing, E Signature, Users, Roles, Business Information, Logs).

## Routes
`/dashboard`, `/payrolls`, `/payrolls/:id`, `/employee-advances`, `/loans`, `/loans/:id`, `/unpaid-leaves`, `/employees`, `/employees/create`, `/employees/:id`, `/employees/:id/edit`, `/payroll-components[/deductions|/system]`, `/nominals`, `/departments`, `/designations`, `/tax-settings/social-security`, `/printing`, `/printing/:id/design`, `/e-signatures`, `/users`, `/roles`, `/roles/:id`, `/business-information`, `/audit-logs`.

## Screens

### Dashboard
Cards: active employees (total below), active loans (outstanding below), advances this month, quick actions. Workforce by status with system user count. Recent employees. News and updates with view action. Recent loans.

### Payrolls
List as specified; numeric IDs; row delete for open ones. Creating while one is open shows "Another payroll is open, first approve to create new payroll."
**Detail (Open):** Calculate Payroll, Delete Payroll; information block; calculation status "Not Calculated"; four summary totals with a note that tax is not yet calculated; employee table with search, department filter, Bulk Actions, Import Components, Add Employees.
**Detail (Approved):** All Payslips; calculation status shows approval time. No Reopen button was visible while another payroll was open *(inferred: reopen is hidden then)*.
An approved payroll with zero employees exists, so approval does not require employees *(inferred)*.
"Calculate" generates deductions that can then be removed (seen in logs).

### Advances
Dialog: transaction date*, payroll date*, bank account*; rows of employee*, nominal account*, amount*, reference, description; Add Row; Save & Close.

### Loans
Cards: total, active, active balance. Row actions: view, edit, add repayment, close, delete; edit monthly deduction.
**Add:** employee*, nominal account*, loan date*, **deduction start date***, amount*, already repaid*, monthly deduction*, notes; live summary.
**Repayment (outside payroll):** date*, amount*, bank*, reference no, description. Reduces balance immediately.
**Detail:** all loan fields and payroll repayment history.

### Unpaid Leave
**Add:** payroll month*, record date*, search and filters, one row per eligible employee: unpaid days, late allowed (prefilled), late actual.
**Import:** month, record date, template filtered by department/designation; .xlsx/.csv, 2 MB, 2,000 rows.
Template columns: Employee Code, Employee Name, Designation, Department, Unpaid Leave Days, Late Arrivals.

### Employees
List, search, three filters, row delete, Bulk Actions (add, update, delete components: pick component, then employees).
**Form:** four tabs with Back/Next.
- Details: as specified, plus Employee Code input. Net salary nominal defaults to 1008.
- Salary: table of component, type, unit, rate, amount; Base Salary locked; totals. Note: recurring amounts apply from the next unfinalised payroll; partial months are adjusted manually in the draft payroll.
- Tax: switches Income Tax, EOBI, Social Security, Tax on monthly pay only; registration numbers; province (shows resolved scheme); opening date, taxable salary, tax deducted.
- Payment: method (e.g. Bank Transfer), bank, title, account number/IBAN; "method can be overridden when payment is processed".

**Import** (.xlsx/.csv, 2 MB, 5,000 employees). Template columns:
External Code, Title, First Name, Last Name, Father / Spouse Name, CNIC, Date of Birth, Gender, Mobile Number, Email, Department, Designation, Joining Date, Payroll Start Date, Leaving Date, Base Salary, Late Arrivals Allowed, Deduction per Late Arrival, Net Salary Nominal, Address, Remarks, Income Tax Applicable, EOBI Applicable, Social Security Applicable, Provident Fund Applicable, Tax on Monthly Pay Only, NTN, EOBI Registration No., Social Security Registration No., PF Membership No., Work Province, Payment Method, Bank Name, Account Title, Account Number, IBAN, Opening Balance Date, Opening Taxable Salary, Opening Income Tax Deducted.
Departments and designations are given by code (DP001, DG001), dates as dd/mm/yyyy, flags as Yes/No.
**Import components:** choose components, departments, designations, download template (5,000 rows).

### Components
Tabs Earnings, Deductions, System. Codes E001 (Basic Salary), D..., S001-S009. Activate/deactivate toggle.
**Earning:** code, name*, nominal*, flags Income Tax / Social Security / EOBI.
**Deduction:** code, name*, nominal*, Pre-Tax or Post-Tax.
**System edit (type and code locked):**
| Component | Editable |
|---|---|
| S001, S007 | payable nominal (S002, S003 not opened) |
| S004 Provident Fund | payable nominal, employer nominal, employee rate %, employer rate % of "PF-applicable salary" |
| S008 | nominal; pre-tax with IT/SS/EOBI flags (S009 shows the same flags) |
| S005, S006 | no edit |
S004 is inactive by default.

### Chart of Accounts
Number*, name*, is bank; status; export; Link & Sync from FA; page size selector. Accounts 1004-1006 were inactive in the trial company.

### Departments, Designations
Name only; code generated.

### Social Security
One row per province (AJK, Balochistan, Capital Territory, Gilgit Baltistan, Khyber Pakhtunkhwa, Punjab, Sindh): choose a scheme and switch on or off. Schemes seen: "Flat Rate", "Self-Assessment Scheme (Fixed)"; some provinces have none. No rate fields, and no screen for income tax or EOBI rates *(inferred: the platform maintains rates)*.

### Printing
List: name, type, page size, orientation, status; default marker; Add Template.
**Designer:** Preview, PDF, Save Design, restore per section.
- Style: name, title, page size, orientation, header layout (columns), base font size, four margins (mm), text and table header colours, page numbers, header every page, footer last page, footer every page.
- Header & Footer: company details and logo; drag and toggle fields into top, left, right zones; business footer (500 chars).
- Document Header: draggable employee code, name, department, designation; payroll month, year, pay period, CNIC, joining date, payment method, period from, to.
- Summary: Net Salary; footer note (500 chars); four signature slots (on, name, label, e-signature).

### E Signature
Name*, image* (JPG/PNG/WEBP, 2 MB), status.

### Users and Roles
**New user:** full name*, email*, mobile, user type*, role*, IP restriction switch. No password field *(inferred: invite or emailed credentials)*.
**Roles:** name, permission chips with Select all. The groups match the specification exactly: there are **no** permissions for Dashboard, Users, Roles or Business Information.

### Business Information
As specified.

### Logs
Search; user, event, record and date filters; expandable rows; page size. Events: Created, Updated, Action (e.g. calculated deductions, removed calculated deductions, exported journal).

## Not observed
Creating a payroll, calculated payslip lines, approve, reopen, payslip PDF, journal Excel content, component import template.
