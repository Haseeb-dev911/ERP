# FastHR: what was verified

Checked on 30 December 2026 with the owner's HR login, on top of
`FastHR module - full map.md`. Nothing was saved, posted, sent or deleted in FastHR.

| Level | Meaning |
|---|---|
| **Form** | The screen or field was seen. Its behaviour was not tested. |
| **Run** | An action that changes nothing was executed. |
| **Result** | The outcome was compared with inputs and a rule was confirmed. |

## Leave pro rata (Result)

The "Calculate Leave Adjustment" calculator was run with many inputs; only **Calculate** was
pressed. Test employee: 20-day annual policy (Monthly, "Nearest Half", 2 decimals), leave year
1 January to 31 December 2026.

### Joining

```
months      = whole months after the joining month
            + days left in the joining month, joining day included / days in that month
entitlement = allowance / 12 × months, rounded UP to the next half day
adjustment  = entitlement − allowance
```

| Joining date | Result | | Joining date | Result |
|---|---|---|---|---|
| 1 Jan, 2 Jan | 20 | | 1 Jul, 2 Jul | 10 |
| 31 Jan, 1 Feb | 18.5 | | 1 Oct | 5 |
| 15 Feb | 17.5 | | 1 Nov | 3.5 |
| 1 Mar | 17 | | 30 Nov, 1 Dec, 2 Dec | 2 |
| 1 Apr | 15 | | 15 Dec, 16 Dec | 1 |
| 15 Jun, 16 Jun | 11 | | 31 Dec | 0.5 |

All fit the rule. A day-based rule and true nearest-half rounding each fail several of them.

### Termination

The same monthly rule from the **start of the leave year** to the end date (31 Mar → 5,
1 May → 7, 15 Dec → 19.5). The calculator ignores the joining date: the test employee joined on
1 December and an end date of 15 December still gave 19.5.

### Swap

```
entitlement = (old × days before the swap date + new × days from the swap date) / days in the year
              rounded UP to the next half day
adjustment  = entitlement − new allowance
```

Day-based, not monthly: old 365, new 0, swapped 1 March gives 59.

### Displayed "Balance After"

Allowance plus posted adjustments plus this one. Pending leave is not subtracted.

### A contradiction

The test employee has a posted "Joining Pro Rata Adjustment" of **−18.50** (1.5 days) for a
1 December joining. The calculator now gives **2** for the same date. It is not known whether
the posted one was added automatically or by hand; the activity log has no adjustment entries.

## Leave policies (Form)

Five policies. The prorated ones use Monthly, "Nearest Half", 2 decimals. One "Other" policy has
a lifetime limit of 1 request with a 1 year repeat wait. **None uses carry forward or
progression**, so those results cannot be observed here. The progressive table has 10 years with
Allowance, Max Carry Forward and Negative Carry Forward.

## Leave periods (Form)

One Active default period; next year's already exists as Inactive with **Activate**. **Finish**
asks to confirm that holidays and adjustments are posted and approved. Neither was run.

## Attendance

| Point | Level | Finding |
|---|---|---|
| Late Mark After | Form (help text) | "A clock-in later than this many minutes past the shift start is marked as a Late Arrival. 0 = late from the start time." A grace threshold |
| Late duration | Result, for threshold 0 only | Clock-in minus shift start. The only work policy uses 0, so the duration shown for a threshold above 0 is unconfirmed |
| Later shifts | Result | Second and third shifts of a day are also marked late from the morning start (a fault not to copy) |
| Total Hours | Result | Raw clock-out minus clock-in (one shift shows 173h 2m) |
| Break deduction | **Not verifiable** | The only work policy has a 0 minute break |
| Modes | Form | Scope Global or Employee Specific; Onsite, Flexible, Flexible Check-out. No explanation text |
| Locations | Form | Name, radius 50/75/100 m, employees, description, map pin. None configured, so enforcement is unconfirmed |

## Access (Form)

- **Online Access** popup: one field, Email, with Save.
- **Add User**: "User" or "Employee as User"; Employee, First Name, Last Name, Email, Mobile,
  User Type (User, Admin), Role, Group (many), Dashboard (many), Restrict via IP.
- One account can hold the HR Admin, Manager and Employee roles together.
- How a manager's team is decided is **not confirmed**. Employees pick a "Manager" when sending
  TOIL, overtime and claims, and the list is empty without an approver.

## Notifications (Form)

Four messages, all enabled, with `{{variable}}` placeholders: Leave Request, Leave Approval,
Expense Claim Request, Expense Claim Approval.

## Print templates (Form)

Each template has a business header, an employee header in two columns, a table and a summary,
plus a footer note and up to five signatures. "off" fields are hidden by default.

**Business header (all):** Company Name, Branch Name (off), Address, Phone, Email (off), Mobile
(off), Website (off), NTN, CNIC, STN.

**Employee header (all):** left column: Employee Image (off), V.ID, Employee ID, Preferred Name,
Department, Team, Job Title, Title (off), Join Date, Employee Type, Contract Type, Work Policy,
Annual Policy, Casual Policy, Sick Policy, Holiday Calendar, Public Holiday Policy, First,
Middle and Last Name (off), Date of Birth (off), Personal Mobile, Phone and Email. Right column:
Ref No, Work Number, Work Ext., Attendance Mode, Is Manager, Work Mobile, Work Email, Status,
Created By, Created On (off), Printed By (off), Printed On (off), Print Date (off).

Which header fields are on differs: Employee and Leave show most; Equipment, Overtime, TOIL and
Expense Claim show only V.ID, Employee ID, Preferred Name, Department, Team, Ref No, plus:
Overtime and TOIL add Job Title, Status and Created By; Expense Claim adds Job Title, Claim Date
(off), Status and Created By; Equipment adds Created By, Created On and Assigned Date.

| Document | Table columns | Summary |
|---|---|---|
| Employee | Entry Id, Leave Type, Leave Policy, Consumed Unit, From Date, To Date, Reason, Status, Approved / Reject By, Entry Date (off) | Total Entries, Total Units |
| Employee Leave | Same as Employee | Total Entries, Total Units |
| Equipment | Type, Equipment, Returnable, Return Date, Description | Total Items, Returnable Items |
| Overtime | Entry Id (off), Entry Date (off), From Date, To Date, Requested Allowance, Approved Allowance, Detail, Status, Approved / Reject By | Total Entries, Total Allowance |
| TOIL | Entry Id (off), Entry Date (off), From Date, To Date, Allowance, Consumed Allowance, Detail, Status, Approved / Reject By | Total Entries, Total Allowance, Total Consumed |
| Expense Claim | Expense Type, Expense Tag, Expense Date, Remarks, Amount, Tax Amount, Total Amount, Status, Approved / Reject By | Total Items, Amount, Tax, Grand Total |

## Owner's decisions where FastHR could not settle a rule (31 December 2026)

These are **the owner's rules for this ERP, not observed FastHR behaviour**.

| Question | Decision |
|---|---|
| Policy rounding "Nearest Half": FastHR's calculator rounds up | Round up, as the calculator does |
| Termination pro rata for someone who joined during the year: the calculator ignores the joining date | Count from the later of the leave year start and the joining date |
| Break deduction: not verifiable | Take the policy's break off the day's total once the day is longer than the break |
| Carry forward and progression: no FastHR policy uses them | At Finish, unused days carry over up to the positive cap (shortfalls up to the negative cap) and expire after the set months. Progressive years are full years since joining. Shown to HR for confirmation before anything is posted |
| Public sign-up and who may create companies | Sign-up stays open. A user may own some companies and be invited to others, with a role per company |

The contradiction above (a posted −18.50 against a calculated 2) is not explained. This module shows
the calculated figure and posts only when HR presses Post.
