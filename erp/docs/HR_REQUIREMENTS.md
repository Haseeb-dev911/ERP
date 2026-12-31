# HR Dashboard: requirements

Source: the owner's task briefs and "FastHR module - full map" (FastHR read live on 29 Dec 2026).
What was checked in FastHR afterwards is in [HR_REFERENCE_VERIFICATION.md](HR_REFERENCE_VERIFICATION.md).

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
| O2 | The creator of an HR company is its Owner, with HR and Manager abilities | Done |
| O3 | Users, roles, permissions, invitations and Online Access | Done |
| O4 | Manager and Employee access can be given now; their dashboards come later | Access and APIs done. **Screens not built**, as decided |
| O5 | Add an employee with a name first; payroll details later | Done. Payroll runs skip incomplete employees and list them |
| O6 | A user may own companies and be invited to others, with a role in each; sign-up stays open | Done. The company list shows the role |
| O7 | Pro rata rounds up; termination counts from joining; breaks are subtracted; carry forward and progression as described | Done. See [business logic](HR_BUSINESS_LOGIC.md) |

## Dashboard

| Requirement | Tag | Status |
|---|---|---|
| Quick Actions: Add New Employee, Leave Listing, Claim Listing, Overtime, TOIL, Clock In, Clock Out | [Observed] | Done |
| Employee Overview: Total, Online Access, On Leave today, Late Arrivals | [Observed] | Done |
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
| Column "Roles" | [Observed] | Done. Shown to people who manage users and roles **[Implementation decision]** |
| Add: First, Middle, Last Name, Group | [Observed] | Done |
| Import: template, upload, validate, errors, import | [Observed] | Done. All rows or none **[Implementation decision]** |
| Online Access (gives a login by email invitation) | [Observed] | Done |
| Delete | [Observed] | Done. Refused when the employee has payroll or HR history; record a termination instead **[Implementation decision]** |
| Block duplicate Ref No. and work email | [Implementation decision] | Done |
| Entries per page, sortable columns, tick boxes | [Observed] | Done. Tick boxes where a bulk action exists |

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
| Reminder fields | [Observed] | Done. In-app, and email when switched on |
| Header Print with a print template | [Observed] | Done |
| Photo upload with crop | [Observed] | Partial. Upload with an automatic centre crop; no crop editor |
| Several equipment item rows in one record | [Observed] | Partial. One item per record **[Implementation decision]** |
| History popup and Previous / Next on records | [Observed] | Partial. Previous / Next done; no history popup (changes are in Settings → Logs) |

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
| Row action Print; ID column | [Observed] | Partial. Row Print done; no ID column |
| What Approve and Reject change in FastHR | [Not confirmed] | See business logic |
| Balances, adjustments, policy swap, leave periods | [Observed] | Done |
| "Calculate Leave Adjustment" (joining, termination, swap) | [Observed] | Done. Nothing is saved until Post |
| Proration, progression, carry forward, lifetime limits | [Observed] fields; rules verified or the owner's | Done. Hour units are not supported |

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
| Attendance modes Onsite, Flexible, Flexible Check-out | [Observed] | Done for self clock-in. The Employee screens that would use it are not built; the API enforces it |
| Attendance lock date | [Observed] | Done |
| Locations with radius and coordinates | [Observed] | Partial. Employee assignment and geofencing done; no map |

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
| Kudos feed, search, filters, badges, leaderboard | [Observed] | Done. HR may also add kudos **[Implementation decision]** |
| Received and Given tabs; "Total Points" | [Observed] | Not built. The points per badge are [Not confirmed], so the board ranks by count |
| Documents: type, issuer, dates, files, mandatory, read status, reminders | [Observed] | Done |
| "Notify all users", bulk delete | [Observed] | Partial. Bulk delete done; no "Notify all users" (employees have no screen to read documents on) |

## Reports

All 11 reports are built with their criteria, columns, Excel, PDF and print. **[Observed]**

| Requirement | Tag | Status |
|---|---|---|
| Favourites | [Observed] | Done, kept in the browser |
| Report Settings: title, columns, orientation, header, widths, margins | [Observed] | Done. Screen, Excel and PDF follow them |

## Settings

| Item | Status |
|---|---|
| 33 predefined lists | Done. Departments and job titles are the payroll tables |
| Work Policy, Leave Policy, Public Holiday, Leave Period | Done |
| Global Settings (leave types per view, TOIL expiry) | Done |
| Attendance Settings, Locations | Done, without a map |
| Expense Types and Tags | Done |
| Notification Templates (7) | Done. Off by default **[Implementation decision]** |
| Content Settings | Done. Hide, rename and reorder |
| Users and Roles | Done |
| Logs | Done |
| Business Information, E-Signature, Payroll Printing | Reused from payroll (owner only) |
| Print templates for the 6 HR documents | Done. "V.ID" and "Created By / On" are not stored, so they are not offered |
| Notifications panel (bell), My Profile, records per page | Done |
| IP restriction, data limits by Group | Not built |

## Payroll inside HR

Payroll Processing, Advances, Loans, Unpaid Leave, Employee Tax Settings, Payroll Components, Social
Security, Chart of Accounts and Payroll Printing are the existing payroll screens and API, shown in
the HR menu to the company's owner. **[Implementation decision]** See
[HR_IMPLEMENTATION_PROGRESS.md](HR_IMPLEMENTATION_PROGRESS.md#payroll-integration).

## Mistakes in FastHR that are not copied [Observed]

Wrong form title on Kudos; spelling errors; later shifts marked late; open shifts with no warning;
"Total Amount" versus "Net Amount" for the same figure (this app shows amount, tax and total).

## Questions for the owner [Not confirmed]

1. Points per kudos badge.
2. Whether approved overtime should be paid through payroll, or converted to TOIL, and at what rate.
3. Whether unpaid leave and late arrivals should flow from HR into payroll, and by what rule.
4. What "Group" limits.
5. Whether a claim marked Paid must post to payroll or accounts.
6. Flexible Check-out: the location is checked on the way in only. Confirm.
7. Whether the owner should be allowed to approve their own request.
