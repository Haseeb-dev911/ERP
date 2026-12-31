-- Online access: which dashboards a user may open in an HR company, invitations to get there,
-- which employees a manager looks after, and counters that limit outgoing email.

CREATE TYPE "HrDashboard" AS ENUM ('HR', 'MANAGER', 'EMPLOYEE');

-- A role belongs to one dashboard, and a member holds one role per dashboard.
ALTER TABLE "hr_roles" ADD COLUMN "dashboard" "HrDashboard" NOT NULL DEFAULT 'HR';
DROP INDEX "hr_roles_companyId_nameKey_key";
CREATE UNIQUE INDEX "hr_roles_companyId_dashboard_nameKey_key" ON "hr_roles"("companyId", "dashboard", "nameKey");
CREATE UNIQUE INDEX "hr_roles_companyId_id_dashboard_key" ON "hr_roles"("companyId", "id", "dashboard");

ALTER TABLE "hr_members" ADD COLUMN "dashboard" "HrDashboard" NOT NULL DEFAULT 'HR';
ALTER TABLE "hr_members" DROP CONSTRAINT "hr_members_companyId_roleId_fkey";
DROP INDEX "hr_members_companyId_userId_key";
CREATE UNIQUE INDEX "hr_members_companyId_userId_dashboard_key" ON "hr_members"("companyId", "userId", "dashboard");
ALTER TABLE "hr_members" ADD CONSTRAINT "hr_members_companyId_roleId_dashboard_fkey"
  FOREIGN KEY ("companyId", "roleId", "dashboard") REFERENCES "hr_roles"("companyId", "id", "dashboard")
  ON DELETE NO ACTION ON UPDATE NO ACTION;

-- One login is at most one employee of a company.
CREATE UNIQUE INDEX "hr_employees_companyId_userId_key" ON "hr_employees"("companyId", "userId");

CREATE TABLE "hr_invitations" (
  "id" UUID NOT NULL,
  "companyId" UUID NOT NULL,
  "email" TEXT NOT NULL,
  "employeeId" UUID,
  "access" JSONB NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "expiresAt" TIMESTAMPTZ NOT NULL,
  "sentAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "sendCount" INTEGER NOT NULL DEFAULT 1,
  "acceptedAt" TIMESTAMPTZ,
  "acceptedByUserId" UUID,
  "revokedAt" TIMESTAMPTZ,
  "createdByUserId" UUID NOT NULL,
  "createdByName" TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "hr_invitations_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "hr_invitations_tokenHash_key" ON "hr_invitations"("tokenHash");
CREATE INDEX "hr_invitations_companyId_createdAt_idx" ON "hr_invitations"("companyId", "createdAt");
ALTER TABLE "hr_invitations" ADD CONSTRAINT "hr_invitations_companyId_employeeId_fkey"
  FOREIGN KEY ("companyId", "employeeId") REFERENCES "payroll_employees"("companyId", "id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- Who a manager looks after, besides the employees who name them as approver.
CREATE TABLE "hr_manager_scopes" (
  "id" UUID NOT NULL,
  "companyId" UUID NOT NULL,
  "managerId" UUID NOT NULL,
  "employeeId" UUID,
  "teamId" UUID,
  "groupId" UUID,
  CONSTRAINT "hr_manager_scopes_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "hr_manager_scopes_one_target" CHECK (num_nonnulls("employeeId", "teamId", "groupId") = 1)
);
CREATE UNIQUE INDEX "hr_manager_scopes_companyId_managerId_employeeId_key" ON "hr_manager_scopes"("companyId", "managerId", "employeeId");
CREATE UNIQUE INDEX "hr_manager_scopes_companyId_managerId_teamId_key" ON "hr_manager_scopes"("companyId", "managerId", "teamId");
CREATE UNIQUE INDEX "hr_manager_scopes_companyId_managerId_groupId_key" ON "hr_manager_scopes"("companyId", "managerId", "groupId");
ALTER TABLE "hr_manager_scopes" ADD CONSTRAINT "hr_manager_scopes_companyId_managerId_fkey"
  FOREIGN KEY ("companyId", "managerId") REFERENCES "payroll_employees"("companyId", "id") ON DELETE CASCADE ON UPDATE NO ACTION;
ALTER TABLE "hr_manager_scopes" ADD CONSTRAINT "hr_manager_scopes_companyId_employeeId_fkey"
  FOREIGN KEY ("companyId", "employeeId") REFERENCES "payroll_employees"("companyId", "id") ON DELETE CASCADE ON UPDATE NO ACTION;
ALTER TABLE "hr_manager_scopes" ADD CONSTRAINT "hr_manager_scopes_companyId_teamId_fkey"
  FOREIGN KEY ("companyId", "teamId") REFERENCES "hr_list_values"("companyId", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE "hr_manager_scopes" ADD CONSTRAINT "hr_manager_scopes_companyId_groupId_fkey"
  FOREIGN KEY ("companyId", "groupId") REFERENCES "hr_list_values"("companyId", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- Platform table (not tenant data): how much an account, or one address, has been sent today.
CREATE TABLE "rate_counters" (
  "key" TEXT NOT NULL,
  "day" DATE NOT NULL,
  "count" INTEGER NOT NULL,
  CONSTRAINT "rate_counters_pkey" PRIMARY KEY ("key", "day")
);
-- Counted inside the tenant transaction, so a change that rolls back costs nothing.
GRANT SELECT, INSERT, UPDATE ON "rate_counters" TO erp_app;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['hr_invitations', 'hr_manager_scopes']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON %I USING ("companyId" = nullif(current_setting(''app.company_id'', true), '''')::uuid) WITH CHECK ("companyId" = nullif(current_setting(''app.company_id'', true), '''')::uuid)', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO erp_app', t);
  END LOOP;
END $$;

-- A signed-in user may see their own memberships across companies, to list the companies they belong to.
CREATE POLICY own_memberships ON "hr_members" FOR SELECT
  USING ("userId" = nullif(current_setting('app.user_id', true), '')::uuid);

-- The built-in Manager and Employee roles for HR companies that already exist.
INSERT INTO "hr_roles" ("id", "companyId", "name", "nameKey", "dashboard", "permissions")
SELECT gen_random_uuid(), c."id", 'Manager', 'manager', 'MANAGER', ARRAY[
  'team.employees.view', 'team.leaves.view', 'team.leaves.add', 'team.leaves.approve',
  'team.toil.view', 'team.toil.add', 'team.toil.approve',
  'team.overtime.view', 'team.overtime.add', 'team.overtime.approve',
  'team.claims.view', 'team.claims.approve', 'team.calendar.view', 'team.attendance.view', 'team.attendance.clock'
]
FROM "companies" c WHERE c."module" = 'HR'
ON CONFLICT DO NOTHING;

INSERT INTO "hr_roles" ("id", "companyId", "name", "nameKey", "dashboard", "permissions")
SELECT gen_random_uuid(), c."id", 'Employee', 'employee', 'EMPLOYEE', ARRAY[
  'self.attendance.view', 'self.attendance.clock', 'self.leaves.view', 'self.leaves.add',
  'self.toil.view', 'self.toil.add', 'self.overtime.view', 'self.overtime.add',
  'self.expenses.view', 'self.expenses.manage', 'self.claims.view', 'self.claims.add',
  'self.kudos.view', 'self.kudos.add', 'self.calendar.view'
]
FROM "companies" c WHERE c."module" = 'HR'
ON CONFLICT DO NOTHING;

-- Salary and cost figures now have their own permission; roles that see bank details keep seeing them.
UPDATE "hr_roles" SET "permissions" = array_append("permissions", 'salary.view')
WHERE "dashboard" = 'HR' AND 'bank.view' = ANY("permissions") AND NOT 'salary.view' = ANY("permissions");
