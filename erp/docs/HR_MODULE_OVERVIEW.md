# HR module: overview

The HR Dashboard of the ERP, modelled on the behaviour of FastHR. Managers and employees can be
invited and their APIs enforce what they may do; **their screens are not built**.

| Document | What it covers |
|---|---|
| [HR_REQUIREMENTS.md](HR_REQUIREMENTS.md) | What was observed, what is unconfirmed, what was decided, and what is built |
| [HR_DATABASE_DESIGN.md](HR_DATABASE_DESIGN.md) | Tables, keys, constraints, isolation |
| [HR_API_DOCUMENTATION.md](HR_API_DOCUMENTATION.md) | Endpoints and permissions |
| [HR_BUSINESS_LOGIC.md](HR_BUSINESS_LOGIC.md) | Every formula and rule, with its location and tests |
| [HR_SECURITY_REVIEW.md](HR_SECURITY_REVIEW.md) | Security audit and remaining risk |
| [HR_IMPLEMENTATION_PROGRESS.md](HR_IMPLEMENTATION_PROGRESS.md) | Status, test results, gaps, next steps |
| [HR_REFERENCE_VERIFICATION.md](HR_REFERENCE_VERIFICATION.md) | What was checked in FastHR, and the owner's rules where it could not settle one |

## How it fits into the ERP

- One login. After signing in the user picks **Accounts**, **HR** or **Payroll**.
- Each module has its own companies, starting with no data. Creating an HR company makes the
  creator its owner, with every HR and manager permission.
- A user can own some HR companies and be invited to others. Access is per company, with one role
  per dashboard (HR, Manager, Employee).
- HR uses the existing backend, database, authentication, row-level security, audit log, mailer and
  UI components. There is no second database, ORM, auth system or design system.
- **There is no second payroll.** An HR company runs the existing payroll engine on its own
  employees. HR and Payroll read and write the same `payroll_employees` rows.

```
Browser ── /hr/{companyId}/…            ── /api/v1/hr/companies/{companyId}/…       (HR API)
        └─ /hr/{companyId}/payroll/…    ── /api/v1/payroll/companies/{companyId}/…  (existing Payroll API)
                                                        │
                                        PostgreSQL: payroll_* tables + hr_* tables
```

## Where the code is

| Path | Contents |
|---|---|
| `backend/hr/src/shared/` | Permissions, company context, time zones, form schema, settings, files, email |
| `backend/hr/src/modules/` | One folder per feature: access (invitations, users), self (`/me`), team (`/team`), employees, records (profile tabs), leave, attendance, time-requests, expenses, engagement (calendar, kudos, documents), dashboard, reports, printing, notifications, settings, lists, files, companies, meta |
| `backend/hr/tests/` | API and unit tests |
| `backend/prisma/schema/hr.prisma` | HR tables |
| `backend/prisma/migrations/0007_hr/` to `0012_hr_print_templates/` | HR migrations |
| `frontend/hr/src/` | Screens, shell, shared helpers |
| `frontend/src/app/hr/` | Next.js routes (thin files that render the screens) |

Prisma keeps its schema and migrations in one place for the whole application, and Next.js routes
must live under `frontend/src/app`, so those two parts are outside the `hr/` folders.

## Running it

From `erp/backend`:

1. `npm install`
2. `npm run db:migration` applies the pending migrations (`0007` to `0012`). **This changes the
   database named in your `.env`; take a backup first.** See
   [the database design](HR_DATABASE_DESIGN.md) for what each one changes.
3. `npm run dev`. The server also sends due reminders, hourly.

From `erp/frontend`: `npm install`, then `npm run dev` (or `npm run build` and `npm start`).

Then sign in, choose **HR**, and create a company.

## First steps in a new HR company

A new company has the predefined lists, a Monday to Friday work policy (09:00 to 18:00), the leave
year that contains today, default HR, Manager and Employee roles and the payroll masters. To get an employee
ready:

1. **Settings** → lists (Department, Job Title, Team, Calendar), leave policies, holidays.
2. **Employees** → Add Employee (a name is enough).
3. Profile → **Employment** (joining date, department, job title, approvers).
4. Profile → **Policy** (work policy, leave policies, holiday calendar).
5. **Payroll → Employee Tax Settings** (basic salary), if the employee is to be paid.
6. **Online Access** on the employee's row menu, to invite them by email.

Payroll runs skip an employee until the payroll details are complete, and list who was skipped and
what is missing.
