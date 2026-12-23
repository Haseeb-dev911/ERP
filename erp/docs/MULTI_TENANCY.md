# Multi-Tenancy

The tenant is a **company profile that belongs to one module**.

## Rules
- A user may have different companies in Payroll, HR and Accounts, and several per module. [Spec]
- A company name is unique **per owner within a module**, case-insensitive: `unique (owner_user_id, module, lower(name))`. "Arzen" may exist once in each of the three modules, not twice in Payroll. Another owner may also use it. [Rule]
- Registration creates only the user. The company is asked for on first entry to a module. [Rule]
- Access comes only from an active `company_memberships` row.

## Active company
In the URL: `/payroll/[companyId]/...` and `/api/v1/payroll/companies/:companyId/...`. No hidden "current company" on the server, so two tabs cannot mix tenants. The frontend may remember the last one for convenience.

## Enforcement layers
1. `companyContext`: company exists, module matches the route, caller has an active membership, IP restriction passes.
2. Repositories require `companyId`; request bodies may never supply it.
3. Composite foreign keys.
4. PostgreSQL row-level security.

A record in another company returns 404. Every resource gets a cross-company access test.

## Future linking
Sharing employee identity between module companies needs an explicit, user-approved company link. Not built now.
