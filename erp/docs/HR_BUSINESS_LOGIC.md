# HR business logic

Every formula and rule the HR module applies. Paths are under `erp/backend/hr/src/`.

**Verified** means the behaviour was seen in FastHR. **Owner** means FastHR could not show it and the
owner of this system decided it. **Chosen** means it was decided here ([Implementation decision]);
confirm it before relying on it.

Payroll formulas are unchanged and are documented with payroll. HR adds no payroll calculation.

## Summary

| # | Formula | Location | Status | Tests |
|---|---|---|---|---|
| 1 | Leave units | `modules/leave/leave.calc.ts` `countUnits` | Half days verified; counting basis from the policy form | hr-units: "counts only counted days…"; hr-leave: "previews without saving…" |
| 2 | Overlap | `leave.calc.ts` `overlaps` | Chosen | hr-units: "two halves of one day"; hr-leave |
| 3 | Available balance | `leave.calc.ts` `available` | **Verified** | hr-units: "Available = …"; hr-leave |
| 4 | Days exceeding | `leave.service.ts` `evaluate` | Verified message and block | hr-leave: "never exceeds the allowance" |
| 5 | TOIL remaining and expiry | `leave.service.ts` `toilBalances`, `time-requests.service.ts` | Expiry months verified; arithmetic chosen | hr-leave: "earns, expires and spends TOIL once" |
| 6 | Late minutes | `modules/attendance/attendance.calc.ts` `lateBy` | Example verified; threshold rule chosen | hr-units; hr-attendance |
| 7 | Worked time | `attendance.calc.ts` `workedMinutes` | Chosen | hr-units |
| 8 | Expense and claim totals | `modules/expenses/expenses.service.ts` `total` | **Verified** (Total = Amount + Tax) | hr-features: "totals amount and tax exactly" |
| 9 | Membership total | `modules/records/records.service.ts` | Chosen (EE + ER) | hr-employees: "adds contributions up exactly" |
| 10 | Dashboard counts | `modules/dashboard/dashboard.service.ts` | Widgets verified; definitions chosen | hr-features: "counts real records" |
| 11 | Kudos leaderboard | `modules/engagement/engagement.service.ts` | Chosen | hr-features |
| 12 | Report totals and balances | `modules/reports/` | Columns verified; arithmetic chosen | hr-features: reports |
| 13 | Leave period | `modules/companies/`, `modules/settings/policies.service.ts` | Lifecycle verified; one year length chosen | hr-leave: "will not finish…" |
| 14 | Pro rata for joiners and leavers, policy swap | `modules/leave/entitlement.ts` | **Verified** with the calculator; termination start is **Owner** | hr-entitlement |
| 15 | Progressive years and carry forward | `entitlement.ts`, `balance.service.ts` | **Owner** | hr-entitlement |
| 16 | Lifetime limit and repeat wait | `entitlement.ts` `lifetimeProblem` | Chosen | hr-entitlement |
| 17 | Break deduction | `attendance.calc.ts` `dayFigures` | **Owner** | hr-attendance |
| 18 | Attendance location | `attendance.calc.ts` `distanceMetres`, `attendance.service.ts` | Modes seen in FastHR; rules chosen | hr-attendance |

Days and money use `decimal.js`, never floating-point arithmetic.

## Leave

### 1. Units consumed

- **Inputs:** from date, to date, from half, to half, the policy's count basis, work policy,
  holiday calendar.
- **Formula:** `units = Σ over counted days of (1, or 0.5 where that end is a half day)`.
  A single-day request takes its half from "From Half".
- **Counted day:** basis *Calendar days*: every day. Basis *Working days*: a working day of the
  employee's work policy that is not a holiday of their calendar (holidays are skipped only when
  "Public Holiday Policy" is Allowed). TOIL uses working days.
- **Output:** days, to 0.5.
- **Edges:** no counted day → refused. Working-day basis without a work policy → refused with a
  message. A request of several days cannot start with "first half" or end with "second half". At
  most 366 days.

### 2. Overlap

Two requests clash when they claim the same half of the same date. Only PENDING and APPROVED
requests are compared. A morning and an afternoon of one day are two valid requests.

### 3. Available balance

- **Formula:** `Available = Allowance + Adjustments − Approved − Pending`
- **Allowance:** the assigned policy's, or the row for the year of service when the policy is
  progressive; pro rata (formula 14) for someone who joined during the period when the policy is
  prorated. It is worked out each time, not stored.
- **Adjustments:** the signed sum of adjustments in the period, including days carried forward,
  less carried days that have lapsed.
- **Approved and pending:** units of those requests in the period. **Pending reduces the balance.**
- **Output:** days, 2 decimals.
- **"Other" leave:** balance per policy; adjustments do not apply.
- **Changing policy:** days already taken stay counted against the leave type.

### 4. Quota check

`Exceeding = max(0, units − Available)`. Above zero, the request is refused, unless the policy
allows over booking (then a warning). TOIL can never be over booked. Approval re-checks, in case
the allowance was reduced after the request.

Other blocks: leave type switched off in Global Settings; no active policy assigned; dates not
inside one open leave period; during probation when the policy disallows it; minimum months of
service not reached. "Certificate required after N days" warns, and does not block.

### Status changes

| From | Action | To |
|---|---|---|
| (new) | book | PENDING |
| PENDING | approve | APPROVED |
| PENDING | reject | REJECTED |
| PENDING or APPROVED | cancel | CANCELLED |

Nothing in a finished period can be decided. Approved leave must be cancelled before deletion.
Rejected and cancelled leave returns its units. A bulk booking saves all employees or none.

### 5. TOIL

- `Remaining = entry allowance − Σ units of PENDING and APPROVED leave booked on that entry`
- On approval: `expiresOn = toDate + TOIL Expiry Month`; 0 means it does not expire.
- A leave cannot use an entry that expires before the leave's last day.
- One leave uses one entry. How TOIL is *earned* is not calculated: the days are entered by hand.
- An entry with leave booked against it cannot be deleted.

### Adjustments

A signed number of days (up to 2 decimals, not zero) for Annual, Casual or Sick, dated inside an
open period. Nobody but the owner may adjust their own balance.

### 14. Leave adjustment calculator

`Calculate` saves nothing. `Post` works the figures out again and saves only if they still match
what HR saw. Posting the same kind again replaces the earlier entry.

- **Joining:** `months = whole months after the joining month + days left in the joining month
  (joining day included) / days in that month`; `entitlement = allowance / 12 × months`.
- **Termination:** the same, from the **later of the leave year start and the joining date** to the
  end date. (FastHR's calculator counts from the leave year start; the owner chose otherwise.)
- **Swap:** `(old × days before the swap date + new × days from it) / days in the period`, from the
  start of employment in the period.
- **Basis:** the policy's Monthly or Daily; Monthly when it says None.
- **Rounding:** "Nearest Half" rounds **up** to the next half day. "Up" and "Down" round to a whole
  day; "Decimals" to the chosen places (at most 2).
- **Adjustment:** `entitlement − what the policy gives them now`.

FastHR shows one posted value (−18.50) that its own calculator does not reproduce; see
[HR_REFERENCE_VERIFICATION.md](HR_REFERENCE_VERIFICATION.md#a-contradiction).

### 15. Progressive years and carry forward

- **Year of service:** full years completed at the start of the period, plus one. Beyond the last row
  of the table, the last row applies.
- **Finishing a period** first shows what would move, and saves only on confirmation. For each active
  employee and Annual, Casual or Sick policy with carry forward: unused days move to the next period
  up to the positive cap; a shortfall moves as a negative figure up to the negative cap, when the
  policy allows it. An empty cap means no cap.
- **Expiry:** carried days lapse after "Carry Forward Expiry" months of the new period. They are used
  first: only those not taken by that date lapse.
- Periods are finished oldest first, and the next period must exist when there is something to carry.

### 16. Lifetime limit and repeat wait

Counted over pending and approved requests in **every** period, for one policy or all policies of
its limit group. A request is refused when it would exceed the number of requests or days, or falls
within the repeat wait, measured from the earlier request's start or end date. Policies measured in
hours are not supported.

### Policy settings that only warn

"Certificate required after N days" warns and does not block.

## Attendance

### 6. Late minutes

```
delay = clock-in minutes − shift start minutes
late  = delay if delay > "Late Mark After" minutes, else 0
```

- Only the **first** shift of the day, on a working day of a **Fixed** work policy.
- Approved leave covering the start of the day excuses it (a leave that begins with the second half
  of that day does not).
- The day is re-marked whenever its records change. Approving leave *after* the clock-in does not
  re-mark until a record of that day changes.
- A night shift that starts before midnight is judged against that date's start time; overnight
  lateness is not handled.
- **Verified:** FastHR shows lateness as clock-in minus shift start. **Chosen:** once the allowance
  is exceeded the whole delay counts, not only the excess.

### 7. Worked time and breaks

`floor(clock-out − clock-in)` in minutes, per shift. Calculated from instants, so midnight and clock
changes are handled. **Owner's rule for breaks:** the day's finished shifts are added up, and the work
policy's break for that weekday is taken off once the total is longer than the break. Both the raw
and the net figure are shown. Days the policy does not work have no break.

### 18. Modes and location

- The mode is the company's, or the employee's own when modes are set per employee.
- **Onsite:** location checked on clock-in and clock-out. **Flexible Check-out:** on clock-in only
  (chosen; FastHR gives no explanation). **Flexible:** never.
- Applies only to people clocking **themselves**. HR and managers recording for someone are not checked.
- The position must be inside the radius of a location that lists the employee, or lists nobody.
  Distance is the great-circle (haversine) distance. There is no allowance for GPS accuracy.
- The position is what the browser reports, so it can be faked.

### Shift rules

- One open shift per employee; shifts may not overlap.
- Clock-out after clock-in, at most 24 hours later.
- No future times (5 minutes tolerance).
- Needs a joining date, and a date within employment.
- Dates on or before the lock date cannot be changed.
- Open for more than 24 hours → "Missing clock-out"; the real end time must be entered.
- Status shown: Missing clock-out, else Late Arrival (h m), else Present or Clocked In.
- Imports save all rows or none.

## Overtime

Requested and approved minutes are stored separately. Minutes are 00, 15, 30 or 45. Approving
without a figure approves the figure already entered, otherwise what was requested. Only PENDING
entries can be edited or decided. Only someone with `time.approve` can enter the approved figure, and
the overtime report counts it only once the entry is APPROVED. **Overtime is not paid through
payroll.**

## Expenses

### 8. Totals

`Total = Amount + Tax`, 2 decimals. A claim total is the sum over its expenses. Amount must be
above zero.

### Claims

```
expenses (unclaimed) ──submit──► SUBMITTED ──approve──► APPROVED ──pay──► PAID
                                     └──reject──► REJECTED
return to EXPENSES  : from SUBMITTED, APPROVED, REJECTED (claim removed, expenses freed)
return to SUBMITTED : from APPROVED, REJECTED
return to APPROVED  : from PAID
```

- Only the employee's own unclaimed expenses can be submitted, so none is claimed twice.
- The claimant cannot be the named approver.
- A claimed expense and its files cannot be edited.
- **Paid** is a record only: no payment, payslip line or journal entry is created.
- The named approver is told. HR with `claims.approve`, or a manager whose claims these are, can
  decide. Nobody can decide their own. Managers cannot mark a claim Paid.

## Records

### 9. Membership

`Total Contribution = EE Contribution + ER Contribution`. It does not feed payroll.

### Other effects

- Bank record: the new one is Active, others Inactive; the payroll bank fields are updated.
- Termination: status TERMINATED and leaving date set; payroll then prorates and excludes by its
  existing rules. Deleting that record reverses it.
- Policy swap: changes the assigned policy and records the old one. It does not recalculate
  balances.

## Notifications

Events: leave requested, approved, rejected; claim submitted, approved, rejected, returned; overtime
and TOIL entered and decided; reminders on records and company documents.

- **In the app:** saved in the same transaction as the change; one per person per event.
- **Email:** only when that message is switched on in Settings (all are off in a new company), only
  to people who have **accepted online access** and verified their address, and sent after the save.
  A mail failure never undoes the change.
- **Recipients:** the employee's leave approvers (or the claim's chosen approver); when none can sign
  in, the owner and HR with the permission. Never the person who caused it. Nobody whose employment
  has ended.
- Links and domain names are removed; each email names the company.
- **Limits a day:** 200 per company owner; 10 from one person to one other.
- **Reminders** run hourly on the server, look back 30 days, and tell each person once per date.

## Access

- The owner holds every HR and manager permission. A job title grants nothing.
- A person has one role per dashboard (HR, Manager, Employee) in each company.
- Only the owner gives, changes or removes HR access.
- A manager's team is the employees naming them as approver, plus the employees, teams and groups
  chosen for them. Leave and claims follow the leave or expense approver respectively.
- Invitations expire after 72 hours, work once, and can be resent (after 60 seconds) or revoked.
  5 a day to one address from one account, 15 from all accounts.
- Nobody approves their own request. Non-owners cannot adjust their own balance or approvers.

## Dashboard

### 10. Definitions

| Figure | Counted as |
|---|---|
| Total Employees | status ACTIVE |
| Online Access | active employees linked to a user |
| On Leave | distinct employees with APPROVED leave covering today |
| Late Arrivals | distinct employees with a late record dated today |
| Pending Approvals | PENDING leave, TOIL, overtime; SUBMITTED claims |
| Clock In list | today's records and any still open (up to 200) |
| Leave Status | APPROVED leave touching today, tomorrow, or Monday to Sunday of this week |

"Today" is the company's date.

## Kudos

### 11. Leaderboard

Number of kudos received since Monday, the 1st of the month, or 1 January; ties by name. Badge
counts are shown beside it. FastHR's "points" are **[Not confirmed]**.

## Reports

### 12. Rules

- Totals are decimal sums of marked columns.
- Leave Balance: `Assigned = allowance + adjustment`, `Booked = approved + pending`, `Available` as
  in formula 3. TOIL sums unexpired approved entries.
- Time Sheet hours as formula 7.
- Not Signed-in: active employees who have joined and have no record today.
- Claim ID: the first 8 characters of the claim's internal id.
- Ranges: weeks run Monday to Sunday; months are calendar months.

## Leave periods

### 13. Rules

A period is one year from its start date; periods cannot overlap; one is ACTIVE. **Finish** needs
confirmation that holidays and adjustments are posted and that no request is pending, shows the carry
forward (formula 15), and cannot be undone. A new company gets the year containing today.
