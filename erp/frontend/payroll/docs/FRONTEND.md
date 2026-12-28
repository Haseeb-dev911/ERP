# Payroll Frontend

Route files in `src/app/payroll/` are thin; screens are in `payroll/src/screens/`.

Routes under `/payroll/[companyId]`: dashboard (index), `payrolls`, `payrolls/[runId]`, `advances`, `loans`, `leaves`, `employees`, `employees/[employeeId]` (`new` creates), `components`, `accounts`, `departments`, `designations`, `rates`, `social-security`, `logs`, `business`, `signatures`, `printing`, `printing/[templateId]`. `/payroll` is the company picker.

- `/api/*` is rewritten to the backend, so cookies stay first-party.
- `lib/api.ts` adds the CSRF header and refreshes the session once, one at a time across tabs (a reused refresh token revokes the session).
- The server computes all money; the UI only formats it.
- Light and dark follow the system setting.

Account pages: `login`, `signup`, `verify-email`, `forgot-password`, `reset-password`.
The server checks ownership on every request.

## Design
- Light and dark themes are CSS variables in `src/app/globals.css`; the choice is remembered, and follows the system until made.
- Fonts: Plus Jakarta Sans and JetBrains Mono from Google Fonts, served by the app.
- [React Bits](https://reactbits.dev) components (Aurora, BlurText, SpotlightCard) are in `src/components/reactbits`. `components.json` and the root `.mcp.json` let the shadcn MCP server add more.
- Auth screens and state are in `src/features/auth`, laid out like PulseFlow's.
- Ctrl+K jumps to any page.

## Rendering and performance
- Route files are Server Components; screens that need the session, forms or live data are Client Components. Data is fetched in the browser only ([decision 20](../../../docs/DECISIONS.md)).
- There is deliberately no `loading.tsx`: its Suspense fallback added about 300 ms to every navigation. Use `PageLink` (`components/page-link.tsx`) for links between pages; it shows the progress bar until the next page draws. Screens own their loading states with `Pending`.
- The router reuses visited page shells for 300 s (`staleTimes.dynamic`); they hold no data.
- The employee editor is loaded only on its route. Auth page effects load lazily and only on wide screens.

## Server data (TanStack Query)
- One client (`lib/query-client.ts`): fresh for 30 s, kept 10 min, no refetch on focus, no retry. Lookup lists stay fresh for 5 min. Forms that copy a record refetch it on open.
- Keys (`lib/query.ts`) start `api, userId` and contain the company id, so neither can see another's data. Sign-out clears everything.
- After a write, `invalidateAfter` uses the `AFFECTS` map: add a new resource there. Unused affected copies are dropped, visible ones reload.
- A failed read shows a toast (not for 401 or 404). API images come from `useFileUrl`.
- No optimistic updates.

## Forms
**Validation** (`lib/validation.ts`, `lib/use-errors.ts`, `components/field.tsx`): compulsory fields have `*` and the form says "* Required field". Errors show under the input, only for what is being saved (the current step in the employee form), and the first invalid input is focused. Server errors are placed on the field named in the response. Client rules mirror the server's, which remain the authority.

**Drafts** (`lib/drafts.ts`, `lib/use-draft.ts`): saved 400 ms after typing stops and when the page is hidden or closed, restored on return with a notice and a discard button. Kept on validation failure; removed after a successful save or on discard. A draft from an older form shape is merged field by field. When editing, a notice warns if the record changed after the draft began. Forms with passwords and file imports are not saved. Storage and limits: [security](../../../docs/SECURITY.md).

**Employee form** (`screens/employee-editor.tsx`): Personal, Employment, Salary, Tax & Payments. Next validates the step; Previous keeps values; the draft remembers the step. Nothing is sent until Save, so there are no partial employees. Editing allows Save and jumping between steps at any time.

**Salary rows:** each row is `{componentId, unit, rate}`, and amount = unit x rate. Untouched blank rows are not sent. The server validates every row sent, and the next **Calculate** builds payslip lines from the saved components.

## Dialogs
Use `Modal` from `components/ui.tsx`. It renders into `body` over the whole viewport, makes the page and lower dialogs inert, locks scrolling, closes the top one on Escape and returns focus. Do not leave a transform on page containers (for example an animation filled with `both`): it traps fixed overlays.

Never use the browser's `alert`, `confirm` or `prompt`. Ask with `askConfirm` (`components/confirm.tsx`): it stays open while working and closes only on success. Report outcomes with toasts.

## Payroll screens
`screens/payroll-detail.tsx` composes `payroll/{summary,add-employees,payslip,delete-payroll}`; `bulk.tsx` and `import-components.tsx` are shared with the Employees page.
Screen parts live in `payroll/src/{employee,rates,advances,leaves,printing,shell,payroll}/`.

## State: where things live
| State | Home |
|---|---|
| Anything from the server | TanStack Query only; never copied into a store |
| Signed-in user | zustand (`features/auth/store`) |
| The pending confirmation question | zustand (`components/confirm.tsx`) |
| Dialog open, filters, search text, page number | `useState` in the screen |
| Unsaved form values | react-hook-form, with drafts in IndexedDB |

Do not add another state library.
