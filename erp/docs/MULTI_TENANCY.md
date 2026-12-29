# Multi-Tenancy

The tenant is a **company profile that belongs to one module**.

## Rules
- A user may have different companies in Payroll, HR and Accounts, and several per module. [Spec]
- A company name is unique **per owner within a module**, case-insensitive: `unique (owner_user_id, module, lower(name))`. "Arzen" may exist once in each of the three modules, not twice in Payroll. Another owner may also use it. [Rule]
- Registration creates only the user. The company is asked for on first entry to a module. [Rule]
- Payroll and Accounts: access comes only from ownership, `companies.ownerId` must be the signed-in user.
- HR: the owner, or a member with a role (`hr_members`). No member can be added until invitations exist.

## Active company
In the URL: `/payroll/[companyId]/...` and `/api/v1/payroll/companies/:companyId/...` (HR: `/hr/[companyId]/...` and `/api/v1/hr/companies/:companyId/...`). No hidden "current company" on the server, so two tabs cannot mix tenants. The frontend may remember the last one for convenience.

## Enforcement layers
1. `companyContext` (payroll): the company exists, is a PAYROLL or HR company, and the caller owns it. `hrContext` (HR): the company is an HR company and the caller owns it or holds a role in it.
2. Repositories require `companyId`; request bodies may never supply it.
3. Composite foreign keys. Account ids on advances, loans and repayments have none, so services check them (`accounts.guard.ts`).
4. PostgreSQL row-level security.

A record in another company returns 404. Every resource gets a cross-company access test.

## Future linking
Sharing employee identity between module companies needs an explicit, user-approved company link. Not built now. An HR company does not need one: it runs payroll on its own employees.

## Caches and drafts
- Redis keys carry the company id (the user id for the company list), and ownership is checked before a key is read.
- Browser query keys carry the user id and company id. Signing out clears them.
- Form drafts are keyed by user, company, form and record.
