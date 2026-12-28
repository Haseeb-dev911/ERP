# Authentication and Authorization

The flow follows [PulseFlow](https://github.com/Haseeb-dev911/pulseflow), on PostgreSQL and Prisma.

## Cookies
| Cookie | Holds | Readable by script | Path | Life |
|---|---|---|---|---|
| erp_access_token | JWT `{sub, type: "access"}` | no | / | 15 minutes |
| erp_refresh_token | random secret, stored hashed | no | /api/v1/auth | 7 days |
| erp_csrf_token | random value echoed in X-CSRF-Token | yes | / | 7 days |

## Flow
- **Signup** emails a 6-digit code and a link. No session until verified.
- **Verify** with the link token, or email + code. Signs in.
- **Login** needs a verified email. 10 wrong passwords lock the account for 15 minutes.
- **Refresh** rotates the token. Reusing an old one revokes the whole session family.
- **Forgot/reset**: code or link, 30 minutes, ends all sessions.
- **Change password** ends the other sessions. **Sign out everywhere** ends all.

Codes allow 5 guesses; at most 5 verification or reset codes are sent an hour.

Access tokens are stateless: after sign-out or a password reset, a copied access token keeps working until it expires (15 minutes).

Passwords are bcrypt (12 rounds), at least 6 characters. Older argon2 hashes are upgraded at the next sign-in.

## Who has access
This is a multi-tenant product: anyone can register, with any email provider. Each user owns the companies they create, has full access to them, and cannot reach anyone else's. There are no roles, permissions or invitations yet.

Emails are trimmed and lowercased by one Zod schema used by every auth endpoint, and the database enforces the same form (`users_email_normalized` check plus the unique index).
