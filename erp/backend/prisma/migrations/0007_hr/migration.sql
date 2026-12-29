-- CreateEnum
CREATE TYPE "HrRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "HrClaimStatus" AS ENUM ('SUBMITTED', 'APPROVED', 'REJECTED', 'PAID');

-- CreateEnum
CREATE TYPE "HrPeriodStatus" AS ENUM ('OPEN', 'ACTIVE', 'FINISHED');

-- CreateEnum
CREATE TYPE "HrLeaveCategory" AS ENUM ('ANNUAL', 'CASUAL', 'SICK', 'OTHER', 'TOIL');

-- AlterTable
ALTER TABLE "payroll_employees" ALTER COLUMN "gender" DROP NOT NULL,
ALTER COLUMN "dateOfBirth" DROP NOT NULL,
ALTER COLUMN "departmentId" DROP NOT NULL,
ALTER COLUMN "designationId" DROP NOT NULL,
ALTER COLUMN "netSalaryAccountId" DROP NOT NULL,
ALTER COLUMN "joiningDate" DROP NOT NULL,
ALTER COLUMN "payrollStartDate" DROP NOT NULL;

-- CreateTable
CREATE TABLE "hr_list_values" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "list" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nameKey" TEXT NOT NULL,
    "detail" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "hr_list_values_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hr_employees" (
    "companyId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "preferredName" TEXT,
    "middleName" TEXT,
    "groupId" UUID,
    "teamId" UUID,
    "locationId" UUID,
    "employeeType" TEXT,
    "employmentStatus" TEXT,
    "contractType" TEXT,
    "agency" TEXT,
    "probationEndDate" DATE,
    "noticePeriodDays" INTEGER,
    "isManager" BOOLEAN NOT NULL DEFAULT false,
    "personal" JSONB NOT NULL DEFAULT '{}',
    "workPolicyId" UUID,
    "annualPolicyId" UUID,
    "casualPolicyId" UUID,
    "sickPolicyId" UUID,
    "calendarId" UUID,
    "publicHolidayAllowed" BOOLEAN NOT NULL DEFAULT true,
    "attendanceMode" TEXT,
    "userId" UUID,

    CONSTRAINT "hr_employees_pkey" PRIMARY KEY ("companyId","employeeId")
);

-- CreateTable
CREATE TABLE "hr_approvers" (
    "companyId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "approverId" UUID NOT NULL,
    "kind" TEXT NOT NULL,

    CONSTRAINT "hr_approvers_pkey" PRIMARY KEY ("companyId","employeeId","approverId","kind")
);

-- CreateTable
CREATE TABLE "hr_employee_records" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "parentId" UUID,
    "data" JSONB NOT NULL,
    "createdByName" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "hr_employee_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hr_files" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "ownerType" TEXT NOT NULL,
    "ownerId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "hr_files_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hr_work_policies" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "nameKey" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "lateMarkMinutes" INTEGER NOT NULL DEFAULT 0,
    "days" JSONB NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "hr_work_policies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hr_leave_policies" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "category" "HrLeaveCategory" NOT NULL,
    "name" TEXT NOT NULL,
    "nameKey" TEXT NOT NULL,
    "policyCode" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "description" TEXT,
    "countBasis" TEXT NOT NULL,
    "allowance" DECIMAL(7,2) NOT NULL,
    "overBooking" BOOLEAN NOT NULL DEFAULT false,
    "hrOnly" BOOLEAN NOT NULL DEFAULT false,
    "allowDuringProbation" BOOLEAN NOT NULL DEFAULT true,
    "rules" JSONB NOT NULL DEFAULT '{}',

    CONSTRAINT "hr_leave_policies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hr_holidays" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "calendarId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "fromDate" DATE NOT NULL,
    "toDate" DATE NOT NULL,

    CONSTRAINT "hr_holidays_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hr_leave_periods" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "status" "HrPeriodStatus" NOT NULL DEFAULT 'OPEN',

    CONSTRAINT "hr_leave_periods_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hr_leaves" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "periodId" UUID NOT NULL,
    "category" "HrLeaveCategory" NOT NULL,
    "policyId" UUID,
    "subType" TEXT,
    "fromDate" DATE NOT NULL,
    "toDate" DATE NOT NULL,
    "fromHalf" TEXT NOT NULL DEFAULT 'FULL',
    "toHalf" TEXT NOT NULL DEFAULT 'FULL',
    "units" DECIMAL(6,2) NOT NULL,
    "status" "HrRequestStatus" NOT NULL DEFAULT 'PENDING',
    "notes" TEXT,
    "toilId" UUID,
    "decidedByName" TEXT,
    "decidedAt" TIMESTAMPTZ,
    "createdByName" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "hr_leaves_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hr_leave_adjustments" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "periodId" UUID NOT NULL,
    "category" "HrLeaveCategory" NOT NULL,
    "allowance" DECIMAL(6,2) NOT NULL,
    "date" DATE NOT NULL,
    "reason" TEXT,
    "createdByName" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "hr_leave_adjustments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hr_toil" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "fromDate" DATE NOT NULL,
    "toDate" DATE NOT NULL,
    "allowance" DECIMAL(6,2) NOT NULL,
    "detail" TEXT,
    "status" "HrRequestStatus" NOT NULL DEFAULT 'PENDING',
    "expiresOn" DATE,
    "decidedByName" TEXT,
    "decidedAt" TIMESTAMPTZ,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "hr_toil_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hr_overtime" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "fromDate" DATE NOT NULL,
    "toDate" DATE NOT NULL,
    "requestedMinutes" INTEGER NOT NULL,
    "approvedMinutes" INTEGER,
    "detail" TEXT,
    "status" "HrRequestStatus" NOT NULL DEFAULT 'PENDING',
    "decidedByName" TEXT,
    "decidedAt" TIMESTAMPTZ,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "hr_overtime_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hr_attendance" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "date" DATE NOT NULL,
    "inAt" TIMESTAMPTZ NOT NULL,
    "inBy" TEXT NOT NULL,
    "inSource" TEXT NOT NULL,
    "outAt" TIMESTAMPTZ,
    "outBy" TEXT,
    "outSource" TEXT,
    "note" TEXT,
    "lateMinutes" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "hr_attendance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hr_locations" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "nameKey" TEXT NOT NULL,
    "description" TEXT,
    "radius" INTEGER NOT NULL,
    "latitude" DECIMAL(9,6) NOT NULL,
    "longitude" DECIMAL(9,6) NOT NULL,

    CONSTRAINT "hr_locations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hr_expense_types" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "nameKey" TEXT NOT NULL,
    "description" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "hr_expense_types_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hr_expense_tags" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "typeId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "nameKey" TEXT NOT NULL,
    "detail" TEXT,

    CONSTRAINT "hr_expense_tags_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hr_expenses" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "typeId" UUID NOT NULL,
    "tagId" UUID,
    "date" DATE NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "tax" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "notes" TEXT,
    "claimId" UUID,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "hr_expenses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hr_expense_claims" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "managerId" UUID NOT NULL,
    "claimDate" DATE NOT NULL,
    "remarks" TEXT,
    "status" "HrClaimStatus" NOT NULL DEFAULT 'SUBMITTED',
    "decidedByName" TEXT,
    "decidedAt" TIMESTAMPTZ,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "hr_expense_claims_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hr_kudos" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "type" TEXT NOT NULL,
    "badge" TEXT,
    "detail" TEXT,
    "givenByName" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "hr_kudos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hr_documents" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "issuer" TEXT,
    "issuedOn" DATE,
    "expiresOn" DATE,
    "description" TEXT,
    "mandatory" BOOLEAN NOT NULL DEFAULT false,
    "reminderDate" DATE,
    "reminderMessage" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "hr_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hr_document_reads" (
    "companyId" UUID NOT NULL,
    "documentId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "userName" TEXT NOT NULL,
    "readAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "hr_document_reads_pkey" PRIMARY KEY ("companyId","documentId","userId")
);

-- CreateTable
CREATE TABLE "hr_settings" (
    "companyId" UUID NOT NULL,
    "data" JSONB NOT NULL DEFAULT '{}',

    CONSTRAINT "hr_settings_pkey" PRIMARY KEY ("companyId")
);

-- CreateTable
CREATE TABLE "hr_dashboard_layouts" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "widgets" TEXT[],
    "isDefault" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "hr_dashboard_layouts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hr_roles" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "nameKey" TEXT NOT NULL,
    "permissions" TEXT[],

    CONSTRAINT "hr_roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hr_members" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "roleId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "hr_members_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "hr_list_values_companyId_id_key" ON "hr_list_values"("companyId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "hr_list_values_companyId_list_nameKey_key" ON "hr_list_values"("companyId", "list", "nameKey");

-- CreateIndex
CREATE UNIQUE INDEX "hr_list_values_companyId_list_code_key" ON "hr_list_values"("companyId", "list", "code");

-- CreateIndex
CREATE INDEX "hr_employee_records_companyId_employeeId_kind_idx" ON "hr_employee_records"("companyId", "employeeId", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "hr_employee_records_companyId_employeeId_id_key" ON "hr_employee_records"("companyId", "employeeId", "id");

-- CreateIndex
CREATE INDEX "hr_files_companyId_ownerType_ownerId_idx" ON "hr_files"("companyId", "ownerType", "ownerId");

-- CreateIndex
CREATE UNIQUE INDEX "hr_work_policies_companyId_id_key" ON "hr_work_policies"("companyId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "hr_work_policies_companyId_nameKey_key" ON "hr_work_policies"("companyId", "nameKey");

-- CreateIndex
CREATE UNIQUE INDEX "hr_leave_policies_companyId_id_key" ON "hr_leave_policies"("companyId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "hr_leave_policies_companyId_nameKey_key" ON "hr_leave_policies"("companyId", "nameKey");

-- CreateIndex
CREATE UNIQUE INDEX "hr_leave_policies_companyId_policyCode_key" ON "hr_leave_policies"("companyId", "policyCode");

-- CreateIndex
CREATE INDEX "hr_holidays_companyId_fromDate_idx" ON "hr_holidays"("companyId", "fromDate");

-- CreateIndex
CREATE UNIQUE INDEX "hr_leave_periods_companyId_id_key" ON "hr_leave_periods"("companyId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "hr_leave_periods_companyId_startDate_key" ON "hr_leave_periods"("companyId", "startDate");

-- CreateIndex
CREATE INDEX "hr_leaves_companyId_employeeId_fromDate_idx" ON "hr_leaves"("companyId", "employeeId", "fromDate");

-- CreateIndex
CREATE INDEX "hr_leaves_companyId_status_idx" ON "hr_leaves"("companyId", "status");

-- CreateIndex
CREATE INDEX "hr_leaves_companyId_fromDate_toDate_idx" ON "hr_leaves"("companyId", "fromDate", "toDate");

-- CreateIndex
CREATE INDEX "hr_leave_adjustments_companyId_employeeId_periodId_idx" ON "hr_leave_adjustments"("companyId", "employeeId", "periodId");

-- CreateIndex
CREATE INDEX "hr_toil_companyId_employeeId_idx" ON "hr_toil"("companyId", "employeeId");

-- CreateIndex
CREATE INDEX "hr_toil_companyId_status_idx" ON "hr_toil"("companyId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "hr_toil_companyId_id_key" ON "hr_toil"("companyId", "id");

-- CreateIndex
CREATE INDEX "hr_overtime_companyId_employeeId_idx" ON "hr_overtime"("companyId", "employeeId");

-- CreateIndex
CREATE INDEX "hr_overtime_companyId_status_idx" ON "hr_overtime"("companyId", "status");

-- CreateIndex
CREATE INDEX "hr_attendance_companyId_date_idx" ON "hr_attendance"("companyId", "date");

-- CreateIndex
CREATE INDEX "hr_attendance_companyId_employeeId_inAt_idx" ON "hr_attendance"("companyId", "employeeId", "inAt");

-- CreateIndex
CREATE UNIQUE INDEX "hr_locations_companyId_nameKey_key" ON "hr_locations"("companyId", "nameKey");

-- CreateIndex
CREATE UNIQUE INDEX "hr_expense_types_companyId_id_key" ON "hr_expense_types"("companyId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "hr_expense_types_companyId_nameKey_key" ON "hr_expense_types"("companyId", "nameKey");

-- CreateIndex
CREATE UNIQUE INDEX "hr_expense_tags_companyId_typeId_id_key" ON "hr_expense_tags"("companyId", "typeId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "hr_expense_tags_companyId_typeId_nameKey_key" ON "hr_expense_tags"("companyId", "typeId", "nameKey");

-- CreateIndex
CREATE INDEX "hr_expenses_companyId_employeeId_idx" ON "hr_expenses"("companyId", "employeeId");

-- CreateIndex
CREATE INDEX "hr_expenses_companyId_claimId_idx" ON "hr_expenses"("companyId", "claimId");

-- CreateIndex
CREATE INDEX "hr_expense_claims_companyId_status_idx" ON "hr_expense_claims"("companyId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "hr_expense_claims_companyId_id_key" ON "hr_expense_claims"("companyId", "id");

-- CreateIndex
CREATE INDEX "hr_kudos_companyId_createdAt_idx" ON "hr_kudos"("companyId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "hr_documents_companyId_id_key" ON "hr_documents"("companyId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "hr_dashboard_layouts_companyId_userId_name_key" ON "hr_dashboard_layouts"("companyId", "userId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "hr_roles_companyId_id_key" ON "hr_roles"("companyId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "hr_roles_companyId_nameKey_key" ON "hr_roles"("companyId", "nameKey");

-- CreateIndex
CREATE INDEX "hr_members_userId_idx" ON "hr_members"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "hr_members_companyId_userId_key" ON "hr_members"("companyId", "userId");

-- AddForeignKey
ALTER TABLE "hr_employees" ADD CONSTRAINT "hr_employees_companyId_employeeId_fkey" FOREIGN KEY ("companyId", "employeeId") REFERENCES "payroll_employees"("companyId", "id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "hr_employees" ADD CONSTRAINT "hr_employees_companyId_groupId_fkey" FOREIGN KEY ("companyId", "groupId") REFERENCES "hr_list_values"("companyId", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "hr_employees" ADD CONSTRAINT "hr_employees_companyId_teamId_fkey" FOREIGN KEY ("companyId", "teamId") REFERENCES "hr_list_values"("companyId", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "hr_employees" ADD CONSTRAINT "hr_employees_companyId_locationId_fkey" FOREIGN KEY ("companyId", "locationId") REFERENCES "hr_list_values"("companyId", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "hr_employees" ADD CONSTRAINT "hr_employees_companyId_calendarId_fkey" FOREIGN KEY ("companyId", "calendarId") REFERENCES "hr_list_values"("companyId", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "hr_employees" ADD CONSTRAINT "hr_employees_companyId_workPolicyId_fkey" FOREIGN KEY ("companyId", "workPolicyId") REFERENCES "hr_work_policies"("companyId", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "hr_employees" ADD CONSTRAINT "hr_employees_companyId_annualPolicyId_fkey" FOREIGN KEY ("companyId", "annualPolicyId") REFERENCES "hr_leave_policies"("companyId", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "hr_employees" ADD CONSTRAINT "hr_employees_companyId_casualPolicyId_fkey" FOREIGN KEY ("companyId", "casualPolicyId") REFERENCES "hr_leave_policies"("companyId", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "hr_employees" ADD CONSTRAINT "hr_employees_companyId_sickPolicyId_fkey" FOREIGN KEY ("companyId", "sickPolicyId") REFERENCES "hr_leave_policies"("companyId", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "hr_approvers" ADD CONSTRAINT "hr_approvers_companyId_employeeId_fkey" FOREIGN KEY ("companyId", "employeeId") REFERENCES "payroll_employees"("companyId", "id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "hr_approvers" ADD CONSTRAINT "hr_approvers_companyId_approverId_fkey" FOREIGN KEY ("companyId", "approverId") REFERENCES "payroll_employees"("companyId", "id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "hr_employee_records" ADD CONSTRAINT "hr_employee_records_companyId_employeeId_fkey" FOREIGN KEY ("companyId", "employeeId") REFERENCES "payroll_employees"("companyId", "id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "hr_employee_records" ADD CONSTRAINT "hr_employee_records_companyId_employeeId_parentId_fkey" FOREIGN KEY ("companyId", "employeeId", "parentId") REFERENCES "hr_employee_records"("companyId", "employeeId", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "hr_holidays" ADD CONSTRAINT "hr_holidays_companyId_calendarId_fkey" FOREIGN KEY ("companyId", "calendarId") REFERENCES "hr_list_values"("companyId", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "hr_leaves" ADD CONSTRAINT "hr_leaves_companyId_employeeId_fkey" FOREIGN KEY ("companyId", "employeeId") REFERENCES "payroll_employees"("companyId", "id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "hr_leaves" ADD CONSTRAINT "hr_leaves_companyId_periodId_fkey" FOREIGN KEY ("companyId", "periodId") REFERENCES "hr_leave_periods"("companyId", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "hr_leaves" ADD CONSTRAINT "hr_leaves_companyId_policyId_fkey" FOREIGN KEY ("companyId", "policyId") REFERENCES "hr_leave_policies"("companyId", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "hr_leaves" ADD CONSTRAINT "hr_leaves_companyId_toilId_fkey" FOREIGN KEY ("companyId", "toilId") REFERENCES "hr_toil"("companyId", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "hr_leave_adjustments" ADD CONSTRAINT "hr_leave_adjustments_companyId_employeeId_fkey" FOREIGN KEY ("companyId", "employeeId") REFERENCES "payroll_employees"("companyId", "id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "hr_leave_adjustments" ADD CONSTRAINT "hr_leave_adjustments_companyId_periodId_fkey" FOREIGN KEY ("companyId", "periodId") REFERENCES "hr_leave_periods"("companyId", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "hr_toil" ADD CONSTRAINT "hr_toil_companyId_employeeId_fkey" FOREIGN KEY ("companyId", "employeeId") REFERENCES "payroll_employees"("companyId", "id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "hr_overtime" ADD CONSTRAINT "hr_overtime_companyId_employeeId_fkey" FOREIGN KEY ("companyId", "employeeId") REFERENCES "payroll_employees"("companyId", "id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "hr_attendance" ADD CONSTRAINT "hr_attendance_companyId_employeeId_fkey" FOREIGN KEY ("companyId", "employeeId") REFERENCES "payroll_employees"("companyId", "id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "hr_expense_tags" ADD CONSTRAINT "hr_expense_tags_companyId_typeId_fkey" FOREIGN KEY ("companyId", "typeId") REFERENCES "hr_expense_types"("companyId", "id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "hr_expenses" ADD CONSTRAINT "hr_expenses_companyId_employeeId_fkey" FOREIGN KEY ("companyId", "employeeId") REFERENCES "payroll_employees"("companyId", "id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "hr_expenses" ADD CONSTRAINT "hr_expenses_companyId_typeId_fkey" FOREIGN KEY ("companyId", "typeId") REFERENCES "hr_expense_types"("companyId", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "hr_expenses" ADD CONSTRAINT "hr_expenses_companyId_typeId_tagId_fkey" FOREIGN KEY ("companyId", "typeId", "tagId") REFERENCES "hr_expense_tags"("companyId", "typeId", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "hr_expenses" ADD CONSTRAINT "hr_expenses_companyId_claimId_fkey" FOREIGN KEY ("companyId", "claimId") REFERENCES "hr_expense_claims"("companyId", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "hr_expense_claims" ADD CONSTRAINT "hr_expense_claims_companyId_employeeId_fkey" FOREIGN KEY ("companyId", "employeeId") REFERENCES "payroll_employees"("companyId", "id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "hr_expense_claims" ADD CONSTRAINT "hr_expense_claims_companyId_managerId_fkey" FOREIGN KEY ("companyId", "managerId") REFERENCES "payroll_employees"("companyId", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "hr_kudos" ADD CONSTRAINT "hr_kudos_companyId_employeeId_fkey" FOREIGN KEY ("companyId", "employeeId") REFERENCES "payroll_employees"("companyId", "id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "hr_document_reads" ADD CONSTRAINT "hr_document_reads_companyId_documentId_fkey" FOREIGN KEY ("companyId", "documentId") REFERENCES "hr_documents"("companyId", "id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "hr_members" ADD CONSTRAINT "hr_members_companyId_roleId_fkey" FOREIGN KEY ("companyId", "roleId") REFERENCES "hr_roles"("companyId", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;


-- One open shift per employee, and one active leave period per company.
CREATE UNIQUE INDEX "hr_attendance_one_open" ON "hr_attendance" ("companyId", "employeeId") WHERE "outAt" IS NULL;
CREATE UNIQUE INDEX "hr_leave_periods_one_active" ON "hr_leave_periods" ("companyId") WHERE "status" = 'ACTIVE';

-- The same tenant isolation as payroll (0001_init).
DO $$
DECLARE t text;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename LIKE 'hr\_%'
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON %I USING ("companyId" = nullif(current_setting(''app.company_id'', true), '''')::uuid) WITH CHECK ("companyId" = nullif(current_setting(''app.company_id'', true), '''')::uuid)', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO erp_app', t);
  END LOOP;
END $$;
