# HR implementation progress

Updated 30 December 2026. Branch `hr`. Nothing is committed or pushed.

**Overall: partially complete.** The HR Dashboard works end to end; the items under
[Not built](#not-built) are missing.

## Phases

| Phase | Status |
|---|---|
| Discovery (FastHR map and live look) | Done |
| Requirements and design documents | Done |
| Backend | Done, except the items below |
| Frontend (real APIs, no mock data) | Done, except the items below |
| Payroll integration and regression | Done |
| Security review and testing | Done: findings fixed, open items in [HR_SECURITY_REVIEW.md](HR_SECURITY_REVIEW.md) |

## Not built

| Item | Why |
|---|---|
| Inviting users, Online Access, Manager and Employee logins | Next phase |
| Print templates for the 6 HR documents | Not built |
| Proration, carry forward, progression, lifetime limits (stored, not applied) | Formulas not confirmed |
| "Calculate Leave Adjustment" | Formula not confirmed |
| Sending reminders (records, documents) | No scheduler |
| Enforcing attendance modes, geofencing, map, location assignment | Behaviour not confirmed |
| Overtime pay, automatic TOIL from overtime, posting paid claims to payroll | Rules not confirmed |
| Report header designer, column order and widths, margins | Not built |
| Content Settings rename and reorder | Only hiding |
| Notifications panel, My Profile, IP restriction, Group-based data limits | Not built |
| Record history popup, Previous / Next, list sorting, paging and tick boxes, bulk delete | Not built |
| Overnight lateness, Hour-unit leave, several items in one equipment record | Not built |
| Duplicate (policies), "Assign Work Policy" popup, leave-row Print, Roles column | Not built |

## Payroll integration

There is one payroll: the existing one.

| Point | How |
|---|---|
| Same employees | HR creates and edits `payroll_employees` rows |
| HR → payroll fields | Name, work email and mobile, department, job title, joining date, leaving date, status, bank details, Ref No. |
| Defaults set by HR | Saving Employment sets payroll start date (= joining date) and the net salary account (1008) if empty |
| Stale runs | Employment, bank and termination changes mark an open run for recalculation |
| Incomplete employees | Skipped by runs and listed with what is missing |
| Screens and API | The existing payroll screens and endpoints, under the HR menu, for the owner |
| Chart of Accounts | Unchanged; an HR company gets the same seeded accounts and mappings |
| Unpaid leave | Payroll's own screen. **HR leave does not create unpaid leave or deductions** |
| Late arrivals | **HR attendance does not feed payroll's late-arrival count**; it is still entered on the Unpaid Leave screen |

The last two are deliberate: how FastHR moves leave and lateness into pay is not confirmed.

## Changes to existing files

### Payroll backend

| File | Change and reason | Effect |
|---|---|---|
| `backend/prisma/schema/payroll.prisma` | Seven employee columns optional; HR relations | Schema only; see the database design |
| `payroll/src/modules/runs/runs.repository.ts` | Only complete employees are eligible; new query for the rest | Existing complete employees are unaffected |
| `payroll/src/modules/runs/runs.service.ts` | Refuses to calculate without a payroll start date; lists skipped employees | Calculation itself unchanged |
| `payroll/src/modules/runs/runs.controller.ts`, `runs.routes.ts` | `GET /runs/{id}/skipped` | New endpoint |
| `payroll/src/modules/overview/overview.service.ts` | Employee without a department | Shows "—" |
| `payroll/src/modules/transfer/transfer.service.ts` | Same, in exports | Empty cell |
| `payroll/src/modules/employees/employees.service.ts` | Security: delete now checks HR history | **Refused when the employee has HR history; needs migration `0007_hr`** |
| `payroll/src/shared/sheet.ts` | Security: a small upload could crash the API | **Payroll imports now limited to 200 columns and 10 MB unpacked** |

### Shared backend

| File | Change | Effect |
|---|---|---|
| `src/app.ts` | Mounts the HR routers | Additive |
| `src/middleware/company-context.ts` | Payroll API accepts companies of module HR as well as PAYROLL | Still owner only; HR members get 404 |
| `tsconfig.json`, `vitest.config.ts` | Include `hr/` | Build and test only |

### Frontend

| File | Change | Effect |
|---|---|---|
| `src/app/page.tsx` | Was a redirect to `/payroll`; now the module chooser | **Visible change for every user** |
| `src/features/auth/components/login-form.tsx`, `verify-email-card.tsx` | Land on `/` after sign-in | Same |
| `src/features/auth/components/login-form.tsx` | Security: `?next=` could redirect to another site (older than HR) | Only same-site addresses are followed |
| `payroll/src/screens/companies.tsx` | "All modules" link | Additive |
| `payroll/src/lib.ts` | Works inside HR; nullable employee fields | Payroll paths unchanged |
| `payroll/src/screens/employees.tsx`, `leaves.tsx` | Null-safe department and job title | |
| `payroll/src/payroll/add-employees.tsx` | Lists skipped employees | Additive |
| `src/components/form.tsx` | Option to switch off drafts | Default unchanged |
| `src/lib/query.ts` | Company id and cache refresh for HR | Payroll unchanged |
| `src/lib/validation.ts` | Field type `time` | Additive |
| `src/app/globals.css`, `tsconfig.json` | Include `hr/src` | Build only |

No file was deleted. No dependency was added or changed. Accounts: nothing exists to affect.

## Tests

Added under `backend/hr/tests/`: units, employees, leave, attendance, features, security and
hardening (one or more tests for most security findings). The frontend has no test framework.
Lint: the project has no lint script.

Results on 30 December 2026, on the final code:

| Check | Result |
|---|---|
| Backend typecheck | Pass |
| Backend tests | 160: **156 passed, 4 skipped** (need Redis, which was not running), 0 failed assertions |
| Frontend typecheck and production build | Pass |

The 156 did not all pass in one run. The last full run passed 17 of 18 files (153 tests); the worker
for `hr-leave.test.ts` crashed (see below) and that file then passed alone, 12 of 12.

Screens were checked by hand in a browser against the test database **before** the security fixes.
The calendar, overtime and login changes made after that were not re-checked in a browser.

## Known issues

- The backend under Node 24 on Windows sometimes exits (`0xC0000409`) during rapid requests, also
  seen before the HR work. It often crashes a test worker; the file passes when run again. Cause not
  found.
- Some screens could only be checked as the owner, since no other user can be invited.

## Next steps

1. Apply the migration to the real database (`npm run db:migration` in `erp/backend`) **before**
   running this code: payroll's employee delete reads the new tables.
2. Decide the open questions in [HR_REQUIREMENTS.md](HR_REQUIREMENTS.md#questions-for-the-owner-not-confirmed).
3. Next phase: invitations, Manager and Employee dashboards. The roles, permissions, approvers and
   `hr_members` table are ready for it. Endpoints that list company-wide data will need to be
   limited to the manager's team or the employee's own records.
