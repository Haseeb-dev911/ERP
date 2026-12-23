# Coding Standards

- TypeScript `strict`; no `any` without a comment explaining why. ESM.
- `tsc --noEmit` and tests pass before a change is complete (ESLint not set up yet).
- Controllers are wrapped in `handle()` and respond with `send()`.
- Errors: throw `AppError`.
- Types for input come from Zod (`z.infer`).
- Calculation code is pure: no database, no clock, no request objects.
- Logging with Pino [Proposed; not wired up yet].
- Frontend: route files are thin; screens call `api()` / `useGet()`; forms use React Hook Form and show the server's field errors.
- Comments explain why, not what.
- Add a dependency only with a reason recorded in DECISIONS.md.
