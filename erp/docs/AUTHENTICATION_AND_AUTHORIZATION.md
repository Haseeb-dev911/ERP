# Authentication and Authorization

## Identity
One `users` row per person, shared by all modules. Email is unique.

## Sessions (PulseFlow model, hardened)
- Access token: JWT, 15 minutes, carries user id and session id.
- Refresh token: random, stored as a SHA-256 hash, rotated on use; reuse revokes the family.
- Cookies: `erp_access`, `erp_refresh` (path `/api/v1/auth`) HTTP-only; `erp_csrf` readable. `SameSite=Lax`, `Secure` in production.
- `authenticate` checks that the session is not revoked, so logout is immediate. [Proposed]
- CSRF: double-submit token bound to the session with HMAC.

## Passwords [Proposed]
Argon2id; 10 to 128 characters; 10 failed attempts lock the account for 15 minutes; per-IP limits as well.
Login and reset responses do not reveal whether an email exists. Verification and reset tokens are hashed, single use, expiring.

## Team members
An administrator invites by email (Nodemailer). The invitee sets their own password, or signs in to an existing account, then accepts. Admins never see passwords.

## Authorization
- Membership is per company, with user type Admin or User, a role, and an optional IP allowlist. [Spec]
- Permission keys: `module.resource.action`, e.g. `payroll.calculation.approve`. The catalogue is in code; roles are rows per company.
- Admin type holds every permission in that company. [Proposed]
- The last admin of a company cannot be removed or demoted. Users cannot grant permissions they do not hold. [Proposed]
- The backend checks every request; the UI only hides what would fail.

## HR module as built
- The owner of an HR company holds every permission. A member holds their role's permissions.
- The catalogue is `backend/hr/src/shared/permissions.ts`; keys are `area.action`, e.g. `leaves.approve`. Job titles grant nothing.
- Every HR route checks its permission in the backend.
- Nobody can create, change or remove a role that holds a permission they do not hold. Assigning roles must follow the same rule when invitations are built.
- Inviting members is not built, so only owners can sign in to a company today. The invitation, user type and IP allowlist points above are still plans.
