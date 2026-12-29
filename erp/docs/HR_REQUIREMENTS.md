# HR Dashboard: requirements

Source: the owner's task brief and "FastHR module - full map" (FastHR read live on 29 Dec 2026).

## How to read this

| Tag | Meaning |
|---|---|
| **[Observed]** | Seen in FastHR |
| **[Not confirmed]** | Could not be seen in FastHR without saving data, or not clear |
| **[Implementation decision]** | Chosen here. Not a claim about FastHR; change it if the owner says otherwise |

Status: **Done**, **Partial** (what is missing is stated) or **Not built**.

## Owner's decisions

| # | Decision | Status |
|---|---|---|
| O1 | Sign in, choose Accounts, HR or Payroll; each module has its own companies starting with no data | Done. Accounts shows as not yet available |
| O2 | The creator of an HR company works as HR | Done |
| O3 | Build users, roles and permissions now | Partial. Roles and permission checks are built. Inviting users (and therefore Online Access) is **Not built** |
| O4 | Manager and Employee logins come in a later phase | Not built, as decided |
| O5 | Add an employee with a name first; payroll details later | Done. Payroll runs skip incomplete employees and list them |

Reading of O3 and O4 taken together: the permission system is in place now, and the screens that
give other people a login belong to the later phase. **[Implementation decision]**

## Dashboard

| Requirement | Tag | Status |
|---|---|---|
| Quick Actions: Add New Employee, Leave Listing, Claim Listing, Overtime, TOIL, Clock In, Clock Out | [Observed] | Done |
| Employee Overview: Total, Online Access, On Leave today, Late Arrivals | [Observed] | Done. Online Access is 0 until invitations exist |
| Pending Approvals: Leave, TOIL, Overtime, Expenses | [Observed] | Done |
| Attendance: Clock In List, Clock Out List | [Observed] | Done |
| Leave Status: Today, Tomorrow, This Week | [Observed] | Done |
| Saved layouts: create, name, default, choose widgets, switch | [Observed] | Done. Layouts are per user |
| Which statuses count as "on leave", "late" and "pending" | [Not confirmed] | See [business logic](HR_BUSINESS_LOGIC.md#dashboard) |

## Employees

| Requirement | Tag | Status |
|---|---|---|
| List with filters Department, Team, Location, Is Manager, Job Title | [Observed] | Done |
| Columns ID, Ref No., Preferred Name, Mobile, Email, Department, Team, Manager, Title, First and Last Name, Job Title, Joining Date, Status | [Observed] | Done |
| Column "Roles" | [Observed] | Not built: no employee has a login yet |
| Add: First, Middle, Last Name, Group | [Observed] | Done |
| Import: template, upload, validate, errors, import | [Observed] | Done. All rows or none **[Implementation decision]** |
| Online Access (gives a login) | [Observed] | Not built (next phase) |
| Delete | [Observed] | Done. Refused when the employee has payroll or HR history; record a termination instead **[Implementation decision]** |
| Block duplicate Ref No. and work email | [Implementation decision] | Done |
| Entries per page, sortable columns, tick boxes | [Observed] | Not built. Lists have search and filters and show every row |

## Employee profile (19 tabs)

All 19 tabs are present: Personal, Emergency Contact, Employment, Policy, Leave, Notes, Training,
Membership, Education, Appraisal, Objective, Deliverable, Medical Fact, Grievance, Documents,
Equipment, Previous Employment, Termination, Bank Details. **[Observed]** fields are used.

| Requirement | Tag | Status |
|---|---|---|
| Appraisal → Objective → Deliverable links | [Observed] | Done |
| A new bank record deactivates the previous one | [Observed] | Done, and copied to the payroll record **[Implementation decision]** |
| Bank and medical records need their own permissions | [Implementation decision] | Done (grievances use the medical permission) |
| Attachments on Education, Documents, Equipment | [Observed] | Done. 5 files, 2 MB each |
| Reminder fields | [Observed] | Partial. Stored and shown; **no reminder is sent** |
| Header Print with a print template | [Observed] | Partial. Prints the page; no templates |
| Photo upload with crop | [Observed] | Not built |
| Several equipment item rows in one record | [Observed] | Partial. One item per record **[Implementation decision]** |
| History popup and Previous / Next on records | [Observed] | Not built. Changes are in Settings → Logs |

## Leaves

| Requirement | Tag | Status |
|---|---|---|
| Listing with filters Department, Team, Status, Is Manager, Job Title | [Observed] | Done |
| Book for any employee; types Annual, Casual, Sick, Other, TOIL; sick sub-types | [Observed] | Done |
| Full day, first half, second half | [Observed] | Done |
| Preview: days requested and days exceeding | [Observed] | Done |
| Team conflicts | [Observed] | Done |
| Attachments | [Observed] | Done, from the leave's details after saving |
| Bulk "Other" leave | [Observed] | Done for any type except TOIL **[Implementation decision]** |
| Bulk Day / Hour unit | [Observed] | Partial. Days only |
| Pending leave reduces the balance | [Observed] | Done |
| Block a request above the allowance | [Observed] | Done, unless the policy allows over booking |
| Approve, reject | [Observed] | Done. Also cancel **[Implementation decision]** |
| Row action Print; ID column | [Observed] | Not built |
| What Approve and Reject change in FastHR | [Not confirmed] | See business logic |
| Balances, adjustments, policy swap, leave periods | [Observed] | Done |
| "Calculate Leave Adjustment" (joining, termination, swap) | [Observed] | **Not built**: the formula is [Not confirmed] |
| Proration, progression, carry forward, lifetime limits | [Observed] fields, [Not confirmed] formulas | **Stored, not applied** |

## Attendance

| Requirement | Tag | Status |
|---|---|---|
| Clock In, Clock Out (also in bulk), Timesheet, add record | [Observed] | Done |
| Import with validation | [Observed] | Done |
| Several shifts in one day | [Observed] | Done |
| Late mark from the work policy | [Observed] | Done for the first shift only. FastHR also marks later shifts late, which is listed as a mistake not to copy |
| Cannot record without a joining date | [Observed] | Done |
| Forgotten shift stays open | [Observed] | It is shown as "Missing clock-out" after 24 h and must be closed with the real time **[Implementation decision]** |
| Exact total hours and Late Mark formula | [Not confirmed] | Documented in business logic |
| Attendance modes Onsite, Flexible, Flexible Check-out | [Observed] | Partial. Saved and reported, **not enforced** |
| Attendance lock date | [Observed] | Done |
| Locations with radius and coordinates | [Observed] | Partial. Stored; no map, employee assignment or geofencing |

## TOIL and overtime

| Requirement | Tag | Status |
|---|---|---|
| Add, edit, approve, reject, delete, filters | [Observed] | Done |
| Requested and approved hours kept apart | [Observed] | Done |
| TOIL used through leave of type TOIL; expiry 1 to 12 months | [Observed] | Done |
| How TOIL is earned from overtime | [Not confirmed] | No link: TOIL days are typed in |
| Overtime pay | [Not confirmed] | None: overtime does not reach payroll |

## Expenses

| Requirement | Tag | Status |
|---|---|---|
| Expense detail with type, tag, date, amount, tax, total, files | [Observed] | Done |
| Claim: employee, manager, chosen expenses, remarks (250) | [Observed] | Done |
| Statuses Submitted, Approved, Rejected, Paid; return to an earlier step | [Observed] | Done |
| Approve and Paid behaviour | [Not confirmed] | See business logic. "Paid" is a status only; no payment or journal is made |
| One expense cannot be claimed twice | [Implementation decision] | Done |

## Calendar, kudos, company documents

| Requirement | Tag | Status |
|---|---|---|
| Year calendar per employee; team week; colours by type; leave details | [Observed] | Done |
| Kudos feed, search, filters, badges, leaderboard | [Observed] | Done. HR may also add kudos **[Implementation decision]**: in FastHR only employees add them, and there is no employee login yet |
| Received and Given tabs; "Total Points" | [Observed] | Not built. The points per badge are [Not confirmed], so the board ranks by count |
| Documents: type, issuer, dates, files, mandatory, read status, reminders | [Observed] | Done. Due reminders are shown on the page, not emailed |
| "Notify all users", bulk delete | [Observed] | Not built |

## Reports

All 11 reports are built with their criteria, columns, Excel, PDF and print. **[Observed]**

| Requirement | Tag | Status |
|---|---|---|
| Favourites | [Observed] | Done, kept in the browser |
| Report Settings: title, columns, orientation | [Observed] | Partial. Title, hidden columns and orientation only. No business header designer, reorder, widths, margins |

## Settings

| Item | Status |
|---|---|
| 33 predefined lists | Done. Departments and job titles are the payroll tables |
| Work Policy, Leave Policy, Public Holiday, Leave Period | Done (no Duplicate, no "Assign Work Policy" popup) |
| Global Settings (leave types per view, TOIL expiry) | Done. Manager and Employee ticks are saved for the next phase |
| Attendance Settings, Locations | Done / Partial (see Attendance) |
| Expense Types and Tags | Done |
| Notification Templates (4) | Done. Off by default **[Implementation decision]** |
| Content Settings | Partial. Hiding columns and tabs; no rename or reorder |
| Users and Roles | Partial. Roles with permissions; users are listed; none can be added yet |
| Logs | Done |
| Business Information, E-Signature, Payroll Printing | Reused from payroll (owner only) |
| Print templates for the 6 HR documents | **Not built** |
| Notifications panel (bell), My Profile, records per page, IP restriction, data limits by Group | Not built |

## Payroll inside HR

Payroll Processing, Advances, Loans, Unpaid Leave, Employee Tax Settings, Payroll Components, Social
Security, Chart of Accounts and Payroll Printing are the existing payroll screens and API, shown in
the HR menu to the company's owner. **[Implementation decision]** See
[HR_IMPLEMENTATION_PROGRESS.md](HR_IMPLEMENTATION_PROGRESS.md#payroll-integration).

## Mistakes in FastHR that are not copied [Observed]

Wrong form title on Kudos; spelling errors; later shifts marked late; open shifts with no warning;
"Total Amount" versus "Net Amount" for the same figure (this app shows amount, tax and total).

## Questions for the owner [Not confirmed]

1. Proration, carry forward and progression formulas.
2. Points per kudos badge.
3. Whether approved overtime should be paid through payroll, or converted to TOIL, and at what rate.
4. What "Group" limits.
5. What the attendance modes must enforce, and whether clock-in must be location checked.
6. Whether a claim marked Paid must post to payroll or accounts.
