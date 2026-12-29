# HR Module — Security Review

Date: 30 December 2026. Branch: `hr` (not committed).

## Verdict

- An independent read-only review of the HR code and the shared code it touches found **no access from one company to another and no access without signing in**.
- It found **13 issues** (2 High, 5 Medium, 6 Low) and **1 older login redirect** issue. All 14 were changed in code. One of them (L1, activity log) is only partly fixed, by design.
- **This does not make the module "secure".** Some risk remains (see [Open items](#open-items)), the running system was not penetration tested, and several areas were not reviewed (see [Not covered](#not-covered)).

"Latent" below means the issue could not be used yet, because inviting other users is a later phase. It would have become real with the first invitation.

Paths are relative to `erp/`. Unless noted, each fix has a test in `backend/hr/tests/hr-hardening.test.ts`.

## Summary

| # | Severity | Issue | Status |
|---|---|---|---|
| H1 | High | Any registered user could send their own email text to any address | Fixed, residual risk |
| H2 | High | A small upload could crash the API for every company | Fixed, residual risk |
| M1 | Medium | Calendar permission exposed leave types and reasons (latent) | Fixed |
| M2 | Medium | Employee list readable without a permission (latent) | Fixed |
| M3 | Medium | A role manager could give itself every permission (latent) | Fixed |
| M4 | Medium | No limit on stored uploads | Fixed, residual risk |
| M5 | Medium | A requester could set their own "approved" overtime (latent) | Fixed |
| L1 | Low | Activity log showed more than intended (latent) | Partly fixed |
| L2 | Low | Deleting an employee through payroll destroyed HR history | Fixed |
| L3 | Low | Attachments could change around a claim or an approved leave | Fixed |
| L4 | Low | Two requests together could corrupt leave periods | Fixed |
| L5 | Low | Imports accepted over-long values | Fixed |
| L6 | Low | PDF export had no size limit | Fixed |
| X1 | Outside HR | Login page could redirect to another site | Fixed, no automated test |

## Findings

### H1. Email abuse (High)

- **Files:** `backend/hr/src/shared/notify.ts`; callers in `modules/leave/leave.service.ts`, `modules/expenses/expenses.service.ts`.
- **Root cause:** anyone may register and open a company, write the notification subject and text, and type the addresses they go to. Nothing limited how many were sent.
- **Impact:** phishing from the platform's sender. A blocked sender would also break verification and password-reset mail.
- **Fix:** links and domain names are replaced with `[link removed]`; every email ends by naming the company that caused it; each company owner can send 200 notification emails a day.
- **Verification:** tests "carry no links and name the company" and "stop at the account's daily limit".
- **Remaining risk:** text without a link still goes through (for example a phone number, or a domain written with spaces). Recipient addresses are not confirmed. The daily count is held in memory, so it resets on restart and is separate on each server process. Someone can register several accounts.
- **Before public launch:** store the quota in the database and send only to confirmed addresses.

### H2. Upload that crashes the API (High)

- **Files:** `backend/payroll/src/shared/sheet.ts` (used by HR and payroll imports).
- **Root cause:** the upload was limited to 2 MB, but not what it became in memory. Rows were capped after parsing; columns were not capped at all. The problem predates HR.
- **Impact:** the reviewer reproduced it in memory: a file of about 64 KB ran a 256 MB heap out of memory at 200 rows. One such request could stop the service for everyone.
- **Fix:** CSV shape is counted before parsing; spreadsheets are unpacked under a 10 MB ceiling before loading, whatever sizes they claim; at most 200 columns and 5 million characters; HR import routes are rate limited.
- **Verification:** tests "refuse a very wide CSV before parsing it" and "refuse a spreadsheet that unpacks far beyond its size". The existing payroll import tests still pass.
- **Remaining risk:** a file just under the limits still takes noticeable memory and blocks other requests while it is read; this was not measured. Payroll's own import routes have only the global rate limit. Parsing in a worker thread would contain both.
- **Behaviour change:** payroll imports with more than 200 columns, or a CSV padded with thousands of empty lines, are now refused.

### M1. Calendar exposed leave details (Medium, latent)

- **Files:** `modules/engagement/engagement.service.ts`, `engagement.routes.ts`, `modules/leave/leave.routes.ts`, `frontend/hr/src/screens/calendar.tsx`.
- **Root cause:** `calendar.view` alone returned the whole leave record, including sickness and free-text notes. The leave preview also named colleagues on leave.
- **Fix:** without `leaves.view`, a leave shows only as "Leave" with no notes, and the preview lists no colleagues.
- **Verification:** test "hides leave types and reasons from a calendar-only role". The preview change has no test of its own.
- **Remaining risk:** names and absence dates stay visible on the calendar, by design.

### M2. Employee list without permission (Medium, latent)

- **Files:** `modules/meta/meta.routes.ts`.
- **Root cause:** `/options`, which fills drop-downs, checked membership only.
- **Fix:** employees are returned only to roles whose screens pick an employee; expense approvers only with `expenses.manage`.
- **Verification:** test "gives no employee names to a role that never picks an employee".
- **Remaining risk:** roles that do pick an employee see every name and code.

### M3. Self-escalation through roles (Medium, latent)

- **Files:** `modules/settings/admin.service.ts`, `settings.routes.ts`.
- **Root cause:** saving a role never compared its permissions with the caller's.
- **Fix:** nobody can grant, edit or remove a role that holds a permission they do not hold.
- **Verification:** test "does not let a role manager grant, change or remove more than they hold".
- **Remaining risk:** the invitations phase must apply the same rule to assigning roles.

### M4. Unlimited storage (Medium)

- **Files:** `modules/files/files.routes.ts`, `shared/files.ts`, `shared/limits.ts`.
- **Root cause:** 5 files per record, but unlimited records, so the database could be filled.
- **Fix:** 200 MB per company, checked under a lock; uploads rate limited.
- **Verification:** test "stops uploads once the company's storage is used".
- **Remaining risk:** the number of companies per account is not limited, so the total still multiplies. Uploads are checked by extension and file signature only; there is **no malware scanning**.

### M5. Requester-set overtime (Medium, latent)

- **Files:** `modules/time-requests/time-requests.routes.ts`, `modules/reports/reports.definitions.ts`, `frontend/hr/src/screens/time-requests.tsx`.
- **Root cause:** approved hours were accepted from anyone allowed to add a request, and the report totalled them before approval.
- **Fix:** sending approved hours or minutes needs `time.approve`; the report counts approved figures only for approved rows.
- **Verification:** test "lets only an approver set approved overtime, and counts only approved hours".
- **Remaining risk:** a person with both permissions can approve their own request.

### L1. Activity log exposure (Low, latent)

- **Files:** `modules/files/files.routes.ts`, `shared/permissions.ts`.
- **Problem:** `logs.view` shows all activity, including medical, grievance and payroll entries, and file names could reveal private facts.
- **Fix:** file names are no longer written to the log, and the permission's label now says what it includes.
- **Verification:** code inspection only.
- **Remaining risk (accepted for now):** a role with `logs.view` still sees that activity. Give it only to people trusted with it, or ask for the log to be filtered by permission.

### L2. Payroll delete destroyed HR history (Low)

- **Files:** `backend/hr/src/modules/employees/employees.history.ts`, `backend/payroll/src/modules/employees/employees.service.ts`.
- **Root cause:** payroll's delete did not know about HR records.
- **Fix:** both delete paths use one check. An employee with HR history is kept; a termination is recorded instead.
- **Verification:** test "does not let payroll's delete destroy HR history".
- **Deployment note:** payroll's delete now reads HR tables, so migration `0007_hr` must be applied before this code runs.

### L3. Attachment rules (Low)

- **Files:** `modules/files/files.routes.ts`.
- **Root cause:** a receipt could be removed just as its claim was submitted, and someone who could only book leave could remove evidence from an approved leave.
- **Fix:** check and delete happen in one transaction with the employee locked; removing evidence from a decided leave needs `leaves.delete`.
- **Verification:** test "keeps evidence on approved leave unless the role could delete the leave". The claim timing case has no test.
- **Remaining risk:** none identified.

### L4. Leave period races (Low)

- **Files:** `modules/settings/policies.service.ts`, `modules/leave/leave.service.ts`.
- **Root cause:** two requests at once could create overlapping periods (a double allowance), or book into a period being closed.
- **Fix:** period creation is serialised per company; closing and booking lock the period row.
- **Verification:** test "adds only one of two overlapping leave periods sent together". Closing against booking has no test.

### L5. Import value lengths (Low)

- **Files:** `modules/employees/employees.import.ts`.
- **Fix:** imports apply the same length limits as the forms.
- **Verification:** test "report over-long values as row errors".

### L6. Unbounded PDF export (Low)

- **Files:** `modules/reports/reports.export.ts`.
- **Fix:** a PDF holds at most 2,000 rows; exports are rate limited.
- **Verification:** test "refuses a PDF too large to lay out".
- **Remaining risk:** report queries and Excel exports have no row limit.

### X1. Login redirect (outside HR)

- **Files:** `frontend/src/features/auth/components/login-form.tsx`.
- **Root cause:** the check on `?next=` looked at the text, but a browser drops tabs and newlines, so a crafted link could leave the site after sign-in.
- **Fix:** the address is resolved as a browser would and must stay on the same origin.
- **Verification:** a one-off script ran the function against 13 inputs (tab, newline, backslash, double slash, full address, `javascript:`); all stayed on the site. **The frontend has no test suite, so nothing guards this against regression.**

## OWASP mapping

"No issue found" means the reviewed code showed none. It is not proof that none exists.

### OWASP Top 10:2025

| Category | Result |
|---|---|
| A01 Broken Access Control | M1, M2, M3, M5 fixed. Company isolation and route guards: no issue found. Every write passes the existing CSRF and origin checks. |
| A02 Security Misconfiguration | Not reviewed for deployment or Next.js settings. Database user is over-privileged (see Open items). |
| A03 Software Supply Chain Failures | Open advisories in backend dependencies (see below). |
| A04 Cryptographic Failures | HR adds no cryptography. The existing authentication code was not reviewed. |
| A05 Injection | No issue found: raw SQL is parameterised or constant, the HR screens insert no raw HTML, and exported strings are not run as formulas. |
| A06 Insecure Design | H1, L1 (partly), self-approval open. |
| A07 Authentication Failures | HR reuses the existing sign-in. Internals not reviewed. X1 fixed. |
| A08 Software or Data Integrity Failures | L2, L3, L4 fixed. |
| A09 Security Logging and Alerting Failures | Changes are logged. Salary and bank changes record no old or new value. There is no alerting. |
| A10 Mishandling of Exceptional Conditions | H2 fixed. A mail failure never undoes a saved change. |

### OWASP API Security Top 10:2023

| Category | Result |
|---|---|
| API1 Broken Object Level Authorization | No issue found; referenced ids are checked against the company. |
| API2 Broken Authentication | Existing sign-in, not reviewed. |
| API3 Broken Object Property Level Authorization | M1, M5 fixed. |
| API4 Unrestricted Resource Consumption | H2, M4, L6 fixed, with the residual risks above. |
| API5 Broken Function Level Authorization | M2, M3 fixed. |
| API6 Unrestricted Access to Sensitive Business Flows | H1 reduced. |
| API7 Server Side Request Forgery | No issue found: HR makes no requests to addresses that users supply. |
| API8 Security Misconfiguration | See A02. |
| API9 Improper Inventory Management | HR routes are listed in `HR_API_DOCUMENTATION.md`. |
| API10 Unsafe Consumption of APIs | HR consumes no third-party API. |

## Verification runs

Backend typecheck passed. Of 160 backend tests, 156 passed, 4 were skipped (Redis not running) and
none failed an assertion, though not all in one run: a test worker sometimes crashes on Windows.
Frontend typecheck and build passed. Details: [HR_IMPLEMENTATION_PROGRESS.md](HR_IMPLEMENTATION_PROGRESS.md#tests).

## Dependencies

`npm audit --omit=dev` on 30 December 2026: **frontend 0; backend 7** (6 High, 1 Moderate). No package was added, removed or upgraded.

| Package | Comes from | Advisory | Used by this app? |
|---|---|---|---|
| `mysql2` | `prisma` | SQL injection under one MySQL mode | No: the database is PostgreSQL. |
| `effect` | `prisma` | Slow regular expression in one schema feature | No direct use. It belongs to Prisma's configuration loading. |
| `unzipper` | `exceljs` | Writes files outside the target folder when extracting | No direct use. It serves the streaming reader, which the app does not call. |
| `uuid` | `exceljs` | Missing bounds check in v3, v5, v6 | No: `exceljs` calls only v4. |

The other three entries (`prisma`, `@prisma/config`, `exceljs`) are listed because they depend on the four above. "Not used" is a judgement from reading the code, not a proof; upgrade when fixed releases are available.

## Open items

Decide these **before inviting other users**:

1. **Self-approval.** Nothing stops someone approving their own leave, overtime, expense or claim.
2. **Medical certificates attached to leave** need only `leaves.view`.
3. **Previous salary and training cost** need only `profile.view`.
4. **Bank details.** `bank.edit` can redirect a salary, and the log records no old or new value.

Decide these **before public launch**:

5. **Database user.** In the development setup the app connects as the PostgreSQL superuser. Company isolation (row-level security) applies only inside tenant transactions, which switch to a restricted role. Use a non-superuser login in production.
6. Stored email quota and confirmed recipients (H1).
7. Malware scanning for uploads (M4).

## Not covered

- No penetration test against a running deployment.
- Authentication internals, hosting and Next.js configuration.
- The reviewer read only some HR frontend screens in full and searched the rest.
- Payroll code beyond what HR touches.
- Load and concurrency testing beyond the cases named above.
