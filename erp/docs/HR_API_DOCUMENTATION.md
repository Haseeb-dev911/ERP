# HR API

General conventions (envelope, errors, CSRF, cookies) are those of the rest of the ERP:
[API_CONVENTIONS.md](API_CONVENTIONS.md).

- Base path: `/api/v1/hr/companies/{companyId}`
- Every request needs a signed-in session. Every write also needs the CSRF token.
- The company is taken from the URL and checked against the user. A company the user does not
  belong to, or one of another module, answers **404**.
- A missing permission answers **403**. The owner holds every permission.
- The paths below are the **HR side** unless they start with `/me`, `/team` or `/notifications`. An HR
  role is needed for them; an HR user linked to an employee also needs active employment.
- Unknown body fields are rejected (strict schemas).

## Errors

| Code | When |
|---|---|
| 400 | Validation; `errors[]` names each field |
| 401 | No session |
| 403 | Missing permission or CSRF token |
| 404 | Not found, or belongs to another company |
| 409 | Business rule: no quota, overlap, already decided, locked, in use, has history, storage full |
| 429 | Too many imports, uploads or exports: 100 per 15 minutes per address |

## Companies

| Method and path | Body | Permission |
|---|---|---|
| `GET /api/v1/hr/companies` | | signed in: companies owned or invited to, each with `role` and `dashboards` |
| `POST /api/v1/hr/companies` | `name`, `leaveStartMonth` 1-12, `timeZone` (`Asia/Karachi` or `Europe/London`) | signed in |

## Online access

| Method and path | Body | Permission |
|---|---|---|
| `GET /users` | | `roles.manage` |
| `PUT /users/{userId}/access` | `access[]`: `dashboard` (`HR`, `MANAGER`, `EMPLOYEE`), `roleId` | `roles.manage` |
| `DELETE /users/{userId}/access` | | `roles.manage` |
| `GET /invitations`, `POST /invitations` | `email`, `employeeId`, `access[]`, `scope` | `roles.manage` |
| `POST /invitations/{id}/resend`, `DELETE /invitations/{id}` | | `roles.manage` |
| `GET /employees/{employeeId}/access` | | `roles.manage` |
| `PUT /employees/{employeeId}/manager-scope` | `employeeIds[]`, `teamIds[]`, `groupIds[]` | `roles.manage` |

Only the owner may give, change or remove HR access. See
[business logic](HR_BUSINESS_LOGIC.md#access) for the other limits on non-owners.

Public, outside the company base path, rate limited. The emailed token is the proof; it travels in the
body, never in a path:

| Method and path | Body |
|---|---|
| `POST /api/v1/hr/invitations/preview` | `companyId`, `token` |
| `POST /api/v1/hr/invitations/accept` | `companyId`, `token`, and `name` + `password` for a new account |

An existing account must be signed in as the invited address (403 `SIGN_IN_REQUIRED`).

## Employee side (`/me`)

The person is always the signed-in user; an employee id in a request is ignored.

| Method and path | Permission |
|---|---|
| `GET /me`, `GET /me/options` | the Employee dashboard |
| `GET`, `PUT`, `DELETE /me/photo` | the Employee dashboard |
| `GET /me/leave`, `GET /me/leaves` | `self.leaves.view` |
| `POST /me/leaves/preview`, `POST /me/leaves`, `POST /me/leaves/{id}/cancel` (pending only) | `self.leaves.add` |
| `GET /me/attendance`, `GET /me/attendance/status` | `self.attendance.view` |
| `POST /me/attendance/clock-in`, `/clock-out` (`latitude`, `longitude`) | `self.attendance.clock` |
| `GET`, `POST /me/toil`, `/me/overtime` | `self.toil.*`, `self.overtime.*` |
| `GET`, `POST`, `PUT`, `DELETE /me/expenses` | `self.expenses.view` / `self.expenses.manage` |
| `GET`, `POST /me/claims` | `self.claims.view` / `self.claims.add` |
| `GET`, `POST /me/kudos` | `self.kudos.view` / `self.kudos.add` |
| `GET /me/calendar` | `self.calendar.view` |
| `GET`, `POST /me/files`, `GET /me/files/{id}` | the leave or expense permission; 20 MB per employee |

## Manager side (`/team`)

Only the manager's team. Anyone outside it answers 404.

| Method and path | Permission |
|---|---|
| `GET /team` | `team.employees.view` |
| `GET /team/leaves`; `POST /team/leaves/preview`, `POST /team/leaves`; `POST /team/leaves/{id}/approve`, `/reject`, `/cancel` | `team.leaves.view` / `.add` / `.approve` |
| `GET /team/attendance`, `/team/attendance/board`; `POST /team/attendance/clock-in`, `/clock-out` | `team.attendance.view` / `.clock` |
| `GET`, `POST /team/toil`, `/team/overtime`; `POST …/{id}/approve`, `/reject` | `team.toil.*`, `team.overtime.*` |
| `GET /team/claims`, `/team/claims/{id}`; `POST …/{id}/approve`, `/reject` | `team.claims.view` / `.approve` |
| `GET /team/calendar` | `team.calendar.view`; types and notes also need `team.leaves.view` |

## Notifications

| Method and path | Who |
|---|---|
| `GET /notifications` (`unread`, latest 50) | anyone with access, own only |
| `POST /notifications/read` | same |

## Form data and dashboard

| Method and path | Purpose | Permission |
|---|---|---|
| `GET /meta` | Permissions, form definitions, record kinds | member |
| `GET /options` | Choices for selects (lists, policies, expense types; employee names only for roles that pick an employee; expense approvers only with `expenses.manage`) | member |
| `GET /dashboard` | Widget data; sections the role cannot see are `null` | member |
| `GET /layouts`, `POST /layouts`, `PUT /layouts/{id}`, `DELETE /layouts/{id}` | The user's own dashboards: `name`, `widgets[]`, `isDefault` | member |

Widgets: `quickActions`, `employeeOverview`, `pendingApprovals`, `attendance`, `leaveStatus`.

## Employees

| Method and path | Permission |
|---|---|
| `GET /employees` | `employees.view` |
| `GET /employees/{id}` | `profile.view` |
| `POST /employees` (`firstName`, `middleName`, `lastName`, `groupId`) | `employees.add` |
| `PUT /employees/{id}/personal` | `profile.edit` |
| `PUT /employees/{id}/employment` (includes `leaveApproverIds[]`, `expenseApproverIds[]`) | `employees.edit` |
| `PUT /employees/{id}/policy` | `employees.edit` |
| `DELETE /employees/{id}` | `employees.delete` |
| `GET /employees/{id}/photo` | `profile.view` |
| `PUT /employees/{id}/photo` (PNG or JPEG data URL, up to 1 MB), `DELETE …/photo` | `profile.edit` |
| `GET /employees/import/template`, `POST /employees/import` (`fileName`, `data` base64, `validateOnly`) | `employees.import` |

The exact field names of the three forms are returned by `GET /meta`.

Imports take a file of at most 2 MB, 200 columns and 10 MB unpacked (400 otherwise).

## Profile records

`GET | POST /employees/{employeeId}/records/{kind}` and
`PUT | DELETE /employees/{employeeId}/records/{kind}/{id}`

| Kind | Read / write permission |
|---|---|
| `emergency`, `note`, `training`, `membership`, `education`, `appraisal`, `objective`, `deliverable`, `document`, `equipment`, `previousEmployment`, `termination` | `profile.view` / `profile.edit` (writing a termination also needs `employees.edit`) |
| `medical`, `grievance` | `medical.view` / `medical.edit` |
| `bank` | `bank.view` / `bank.edit` |
| `policySwap` | `profile.view` / `employees.edit` |

## Leave

| Method and path | Permission |
|---|---|
| `GET /leaves` (`employeeId`) | `leaves.view` |
| `POST /leaves/preview` | `leaves.add` |
| `POST /leaves`, `POST /leaves/bulk` (`employeeIds[]`) | `leaves.add` |
| `POST /leaves/{id}/approve`, `/reject`, `/cancel` | `leaves.approve` |
| `DELETE /leaves/{id}` | `leaves.delete` |
| `GET /employees/{employeeId}/leave` (`periodId`) | `leaves.view` |
| `POST /employees/{employeeId}/adjustments`, `DELETE …/adjustments/{id}` | `leaves.add` |
| `POST …/adjustments/calculate` (`type`: `JOINING`, `TERMINATION`, `SWAP`; `category`, `date`, `oldPolicyId`) | `leaves.add` |
| `POST …/adjustments/post` (the same plus `adjustment`, the figure shown; 409 if it has changed) | `leaves.add` |

Booking body: `employeeId`, `category` (`ANNUAL`, `CASUAL`, `SICK`, `OTHER`, `TOIL`), `policyId`
(for OTHER), `toilId` (for TOIL), `subType`, `fromDate`, `toDate`, `fromHalf`, `toHalf` (`FULL`,
`FIRST`, `SECOND`), `notes`.

Without `leaves.view`, the preview names no colleagues who are also on leave.

## Attendance

| Method and path | Permission |
|---|---|
| `GET /attendance/board` | `attendance.view` |
| `GET /attendance/timesheet` (`from`, `to`, `employeeId`) | `attendance.view` |
| `POST /attendance/clock-in` (`employeeIds[]`, optional `date` + `time`, `note`) | `attendance.manage` |
| `POST /attendance/clock-out` (`ids[]`, optional `date` + `time`) | `attendance.manage` |
| `POST /attendance`, `PUT /attendance/{id}` (`employeeId`, `inDate`, `inTime`, `outDate`, `outTime`, `note`) | `attendance.manage` |
| `DELETE /attendance/{id}` | `attendance.manage` |
| `GET /attendance/import/template`, `POST /attendance/import` | `attendance.manage` |

Times are the company's clock times; the server converts them.

## TOIL and overtime

For `{kind}` = `toil` or `overtime`:

| Method and path | Permission |
|---|---|
| `GET /{kind}` | `time.view` |
| `POST /{kind}`, `PUT /{kind}/{id}` | `time.add` |
| `POST /{kind}/{id}/approve`, `/reject` | `time.approve` |
| `DELETE /{kind}/{id}` | `time.delete` |

TOIL body: `employeeId`, `fromDate`, `toDate`, `allowance` (days), `detail`. Overtime body adds
`requestedHours`, `requestedMinutes` (0, 15, 30, 45), `approvedHours`, `approvedMinutes`. Sending either
approved field also needs `time.approve`.

## Expenses and claims

| Method and path | Permission |
|---|---|
| `GET /expenses` | `expenses.view` |
| `POST /expenses`, `PUT | DELETE /expenses/{id}` | `expenses.manage` |
| `GET /claims`, `GET /claims/{id}` | `expenses.view` |
| `POST /claims` (`employeeId`, `managerId`, `expenseIds[]`, `remarks`) | `expenses.manage` |
| `POST /claims/{id}/approve`, `/reject`, `/pay` | `claims.approve` |
| `POST /claims/{id}/return` (`to`: `EXPENSES`, `SUBMITTED`, `APPROVED`) | `claims.approve` |

## Calendar, kudos, documents

| Method and path | Permission |
|---|---|
| `GET /calendar` (`year`, `employeeId`), `GET /calendar/team` (`start`) | `calendar.view` |
| `GET /kudos`, `GET /kudos/leaderboard` (`period`: week, month, year) | `kudos.view` |
| `POST /kudos`, `PUT | DELETE /kudos/{id}` | `kudos.manage` |
| `GET /documents`, `POST /documents/{id}/read` | `documents.view` |
| `POST /documents/delete` (`ids[]`, up to 100) | `documents.manage` |
| `POST /documents`, `PUT | DELETE /documents/{id}` | `documents.manage` |

Without `leaves.view`, both calendar endpoints show a leave only as `LEAVE`, with no notes.

## Files

| Method and path | Purpose |
|---|---|
| `GET /files` (`ownerType`, `ownerId`) | List |
| `POST /files` (`ownerType`, `ownerId`, `name`, `data` base64) | Upload |
| `GET /files/{id}` | Download (always as an attachment) |
| `DELETE /files/{id}` | Remove |

`ownerType`: `record`, `expense`, `leave`, `document`. The permission is that of the owner (for
example a bank or medical record needs the bank or medical permission). Limits: 5 files per owner,
2 MB each, 200 MB per company; PDF, PNG, JPG, WEBP, DOCX, XLSX, CSV, TXT, checked against the file's
first bytes. Removing a file from a leave that is no longer pending needs `leaves.delete`.

## Reports

| Method and path | Permission |
|---|---|
| `GET /reports` | `reports.view` |
| `GET /reports/{key}` | `reports.view` and the report's own permission |
| `GET /reports/{key}/export?format=xlsx` or `pdf` | also `reports.export` |
| `PUT | DELETE /reports/{key}/settings` (`title`, `hidden[]`, `order[]`, `columns` (width, align, decimals), `range`, `landscape`, `margins`, `pageNumbers`, `printedDate`, `grandTotal`, `criteria`, `header[]`) | also `settings.manage` |
| `GET /reports/logo` | `reports.view` |

A PDF holds at most 2,000 rows (409 otherwise).

| Key | Also needs |
|---|---|
| `employee` | `profile.view` |
| `employee-policy` | `employees.view` |
| `attendance-setting`, `who-is-in`, `time-sheet`, `not-signed-in` | `attendance.view` |
| `toil`, `overtime` | `time.view` |
| `leave`, `leave-balance` | `leaves.view` |
| `expense-claim` | `expenses.view` |

Criteria: `departmentId`, `teamId`, `employeeId`, `groupBy`, `range` (`today`, `tomorrow`,
`thisWeek`, `lastWeek`, `nextWeek`, `thisMonth`, `lastMonth`, `nextMonth`, `custom` with `from`,
`to`), `attendanceMode`, `category`, `periodId`.

## Print documents

| Method and path | Permission |
|---|---|
| `GET /printing/options`, `GET /printing/templates`, `POST /printing/preview` | `settings.view` |
| `POST /printing/templates`, `PUT | DELETE …/{id}`, `POST …/{id}/copy` | `settings.manage` |
| `GET /print/{document}` (`employeeId` or `claimId`, `templateId`) | the document's own view permission |

`document`: `employee`, `leave`, `equipment`, `overtime`, `toil`, `claim`. Without `profile.view`, only
list-level employee fields are printed. The payslip is printed by payroll, unchanged.

## Settings

| Method and path | Permission |
|---|---|
| `GET /settings` / `PATCH /settings` | `settings.view` / `settings.manage` |
| `GET /attendance-modes` / `PUT /attendance-modes` | `settings.view` / `settings.manage` |
| `/work-policies`, `/leave-policies`, `/holidays`, `/locations`, `/expense-types`, `/expense-tags`: `GET`, `POST`, `PUT /{id}`, `DELETE /{id}` | `settings.view` to read, `settings.manage` to write |
| `GET /leave-periods`, `POST /leave-periods` (`startDate`), `POST …/{id}/activate`, `GET …/{id}/carry-forward` (what finishing would move), `POST …/{id}/finish` (`holidaysPosted`, `adjustmentsPosted`), `DELETE …/{id}` | same |
| `GET /work-policies/assignments` | `settings.view` and `employees.view` |
| `POST /work-policies/{id}/employees` (`employeeIds[]`) | `settings.manage` and `employees.edit` |
| `/lists/{list}`: `GET`, `POST`, `PUT /{id}`, `DELETE /{id}` | same |
| `/roles`: `GET`, `POST`, `PUT /{id}`, `DELETE /{id}`; `GET /users` | `roles.manage`; a role holding a permission the caller lacks cannot be created, changed or removed (403) |
| `GET /logs` (`event`, `user`, `search`, `from`, `to`, `page`) | `logs.view` |

## Account

`PATCH /api/v1/auth/me` (`name`) changes the signed-in person's own name.

## Payroll endpoints used by HR

The HR payroll screens call the existing `/api/v1/payroll/companies/{companyId}/…` API with the HR
company's id. That API now accepts companies of module `PAYROLL` or `HR`, and still only from the
company's **owner**.

One endpoint was added: `GET /api/v1/payroll/companies/{companyId}/runs/{id}/skipped`, listing
active employees left off a run and what each is missing.

One endpoint changed behaviour: `DELETE …/employees/{id}` answers **409** when the employee has HR
history.
