# AI Context

Read this first in every development session.

## What this is
A multi-tenant modular ERP. Payroll is built, and so is the HR Dashboard ([HR_MODULE_OVERVIEW.md](HR_MODULE_OVERVIEW.md)). Do not create or change anything for Accounts, or the HR Manager and Employee dashboards, until the owner assigns them.

## Stack
TypeScript everywhere. Next.js (App Router), React, Tailwind 4, React Hook Form, TanStack Query. Express 5, Zod, PostgreSQL, Prisma 7 (pinned; 8 has a different CLI). Nodemailer for email.

## References
- Architecture: https://github.com/Haseeb-dev911/pulseflow (adapt, do not copy blindly; it uses MongoDB).
- Function: FastPayroll. No copying of branding, assets or code.

## Working rules
- Ask before assuming a business rule. Unknown rules are tagged **[Open]**.
- Never invent credentials or secrets. Never print or commit env values.
- One module at a time. Explain the approach before major changes.
- Update docs in the same change as the code. A placeholder is never "done".

## Provenance tags used in docs
| Tag | Meaning |
|---|---|
| [Spec] | From the owner's specification or product research |
| [Rule] | Implementation rule set by the owner |
| [Proposed] | Technical recommendation, can be changed |
| [Open] | Unconfirmed; ask before implementing |

## Where things are
`erp/backend/` API (`src/` shared, `payroll/{src,docs,tests}`, `hr/{src,tests}`) · `erp/frontend/` Next.js (`src/` shared, `payroll/{src,docs}`, `hr/src`) · `erp/docs/` global docs.
