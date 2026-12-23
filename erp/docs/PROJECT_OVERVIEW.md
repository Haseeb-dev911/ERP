# Project Overview

A production ERP with three independently organized modules: Accounts, HR, Payroll.

## Phase 1 scope
1. Register and sign in.
2. Open Payroll (no module selection screen while it is the only module).
3. Select or create a Payroll company.
4. Full Payroll module (see [Payroll features](../backend/payroll/docs/FEATURES.md)).

## Out of scope until assigned
HR and Accounts features; Chart of Accounts "Link & Sync" (shown disabled, labelled as a future phase, no backend).

## Flow
Register (creates the account only) -> /payroll -> pick or create company -> /payroll/[companyId].

## UI direction [Spec]
Professional, neutral, light first with dark theme, responsive, clear hierarchy, loading, empty and error states. No neon, heavy gradients, glassmorphism or flashy animation. Large forms use tabs. Tables support search, filters, sorting, pagination, row actions, bulk selection, skeletons. No fake buttons.
