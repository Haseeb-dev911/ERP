-- A company has at most one open payroll, even when two requests arrive together.
CREATE UNIQUE INDEX "payroll_runs_one_open_key" ON "payroll_runs" ("companyId") WHERE "status" = 'OPEN';
