# HR implementation progress

Updated 31 December 2026. Branch `hr`. The first build is committed on the branch; the work of
31 December is in the working tree, not committed.

**Overall: partially complete.** The HR Dashboard works end to end; the items under
[Not built](#not-built) are missing.

## Phases

| Phase | Status |
|---|---|
| HR Dashboard (first build) | Done |
| Online access: invitations, roles, Manager and Employee APIs, self-approval block | Done |
| Leave: pro rata, adjustment calculator, progression, carry forward, limits | Done |
| Attendance: breaks, modes, geofencing, location assignment | Done |
| Notifications and reminders | Done |
| Print templates for the six documents, report layout settings | Done |
| Profile photo, My Profile, list sorting and paging, bulk actions | Done |
| Security review and fixes | Done: see [HR_SECURITY_REVIEW.md](HR_SECURITY_REVIEW.md) |

## Not built

| Item | Why |
|---|---|
| Manager and Employee screens | Out of scope for now. Their APIs exist and are tested |
| Overtime pay, TOIL from overtime, claims to payroll, HR leave and lateness to payroll | Rules not confirmed |
| "Notify all users" on documents | Employees have no screen to read them on |
| IP restriction, data limits by Group | Behaviour not confirmed |
| Record history popup | Changes are in Settings → Logs |
| Kudos Received and Given tabs, points | Points per badge not confirmed |
| Interactive photo crop; a photo for a user who is not an employee | The crop is automatic |
| Attendance map | |
| Overnight lateness, leave in hours, several items in one equipment record | |
| "V.ID" and "Created By / On" on printouts | Not stored |

## Payroll integration

There is one payroll: the existing one.

| Point | How |
|---|---|
| Same employees | HR creates and edits `payroll_employees` rows |
| HR → payroll fields | Name, work email and mobile, department, job title, joining date, leaving date, status, bank details, Ref No. |
| Defaults set by HR | Saving Employment sets payroll start date (= joining date) and the net salary account (1008) if empty |
| Stale runs | Employment, bank and termination changes mark an open run for recalculation |
| Incomplete employees | Skipped by runs and listed with what is missing |
| Screens and API | The existing payroll screens and endpoints, under the HR menu, for the owner only |
| Chart of Accounts | Unchanged; an HR company gets the same seeded accounts and mappings |
| Unpaid leave | Payroll's own screen. **HR leave does not create unpaid leave or deductions** |
| Late arrivals | **HR attendance does not feed payroll's late-arrival count**; it is still entered on the Unpaid Leave screen |

The last two are deliberate: how FastHR moves leave and lateness into pay is not confirmed. The work
of 31 December changed no payroll calculation and no payroll backend file.

## Changes to existing files

### First build

| File | Change and reason | Effect |
|---|---|---|
| `backend/prisma/schema/payroll.prisma` | Seven employee columns optional; HR relations | Schema only |
| `payroll/src/modules/runs/*` | Only complete employees are eligible; lists the rest; `GET /runs/{id}/skipped` | Calculation unchanged |
| `payroll/src/modules/overview`, `transfer` | Employee without a department | Shows "—" or an empty cell |
| `payroll/src/modules/employees/employees.service.ts` | Delete checks HR history | **Refused when the employee has HR history; needs migration `0007_hr`** |
| `payroll/src/shared/sheet.ts` | A small upload could crash the API | **Payroll imports limited to 200 columns and 10 MB unpacked** |
| `src/app.ts`, `src/middleware/company-context.ts` | Mount HR; payroll API accepts HR companies from their owner | Additive |
| `frontend/src/app/page.tsx`, sign-in screens | Land on the module chooser | **Visible change for every user** |
| `frontend/src/features/auth/components/login-form.tsx` | `?next=` could redirect to another site | Same-site only |

### 31 December

| File | Change | Effect on the rest of the ERP |
|---|---|---|
| `backend/src/app.ts`, `server.ts` | Public invitation routes; hourly reminders | Additive |
| `backend/src/database/prisma.ts` | `withUser`, `withAccountsAndTenant` | Additive |
| `backend/src/modules/auth/*` | `PATCH /auth/me` (own name) | Additive |
| `backend/src/infrastructure/email/*` | Invitation emails; the 6-digit code is now optional in the layout | Existing emails render as before |
| `backend/prisma/schema/platform.prisma` | `rate_counters` | New table |
| `frontend/payroll/src/shell/account-menu.tsx` | "My Profile" | Visible in payroll too |
| `frontend/src/components/ui.tsx` | Sorting, page size, tick boxes, all opt-in | Payroll tables unchanged: the chosen page size applies only to tables that opt in |
| `frontend/src/components/form.tsx`, `files.tsx` | A form may save in its own way; square photo helper | Defaults unchanged |
| `frontend/src/app/accept-invite`, `features/auth` | Accept-invitation page | New |

No dependency was added, removed or upgraded.

## Behaviour changes to know about

- Notification emails now go **only to people who accepted online access**, no longer to whatever
  address is on an employee record.
- Nobody can approve their own request, the owner included. A company with one approver who is also
  an employee needs a second one.
- HR staff cannot change their own leave balance or approvers, or cancel their own approved leave.
- Certificates on sick leave need medical access; salary and cost figures need "View and edit salary
  and cost figures" (existing HR roles were given it by the migration).

## Tests

Run on 31 December 2026 on the final code (Node 24.15, Windows 11, test database).

| Check | Result |
|---|---|
| Type check, backend and frontend | Pass |
| Frontend production build | Pass |
| Payroll tests | 76 passed, 4 skipped (they need Redis), 0 failed |
| HR tests | 179 passed, 0 failed |
| All 25 test files, each in its own process | All passed; 255 passed, 4 skipped. Three files were hit by the Windows crash (four crashes) and passed when run again |
| Whole suite in one `npx vitest run` | **Never completed.** Seven attempts each lost 1 to 5 files to the crash; no assertion failed in the files that ran |

**Browser** (headless Edge against the test database): company setup, employees, sorting, photo,
My Profile, settings, bulk delete, invite and accept (from the row menu and from Add Employee), the
leave calculator and posting, finishing a
period with carry forward, a print template with PDF preview, report layout save and restore,
attendance modes and a location, manager invite and revoke, HR roles and HR staff invite. This found
one fault, now fixed: a report with no date filter disappeared from the screen after its layout was
saved.

**Not tested:** delivery through a real mail server, clocking in with a real device position in a
browser, load, and a deployed system. The frontend has no automated tests.

## Known issues

- The backend under Node 24 on Windows sometimes exits silently (`0xC0000409`) during rapid
  requests; this predates the HR work. It hits test workers and the running development server.
  **Cause not found.** Ruled out: the thread or fork pool, Maglev, TurboFan for WebAssembly
  (`--liftoff-only`), per-test server restarts, third-party DLLs. Not yet tried: another Node
  version (22 LTS).
- The API cannot yet run with a restricted database login: see
  [Database account](HR_SECURITY_REVIEW.md#database-account).
- The frontend has no test suite.

## Next steps

1. Back up the real database, then apply the migrations (`npm run db:migration` in `erp/backend`)
   **before** running this code. On 31 December the local development database had `0007` and was
   missing `0008` to `0012`; a database that never ran the first build needs `0007` too.
2. Decide the open questions in [HR_REQUIREMENTS.md](HR_REQUIREMENTS.md#questions-for-the-owner-not-confirmed).
3. Manager and Employee screens.
