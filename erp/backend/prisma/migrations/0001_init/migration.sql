-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "ComponentKind" AS ENUM ('EARNING', 'DEDUCTION', 'SYSTEM');

-- CreateEnum
CREATE TYPE "DeductionType" AS ENUM ('PRE_TAX', 'POST_TAX');

-- CreateEnum
CREATE TYPE "EmployeeStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'TERMINATED');

-- CreateEnum
CREATE TYPE "RunStatus" AS ENUM ('OPEN', 'APPROVED');

-- CreateEnum
CREATE TYPE "LoanStatus" AS ENUM ('ACTIVE', 'CLOSED');

-- CreateEnum
CREATE TYPE "SchemeType" AS ENUM ('FLAT_RATE', 'FIXED');

-- CreateEnum
CREATE TYPE "LineKind" AS ENUM ('EARNING', 'DEDUCTION', 'EMPLOYER');

-- CreateEnum
CREATE TYPE "ModuleKey" AS ENUM ('PAYROLL', 'HR', 'ACCOUNTS');

-- CreateEnum
CREATE TYPE "UserType" AS ENUM ('ADMIN', 'USER');

-- CreateTable
CREATE TABLE "payroll_departments" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nameKey" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "payroll_departments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payroll_designations" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nameKey" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "payroll_designations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payroll_accounts" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "isBank" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "payroll_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payroll_components" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "ComponentKind" NOT NULL,
    "deductionType" "DeductionType",
    "incomeTax" BOOLEAN NOT NULL DEFAULT false,
    "socialSecurity" BOOLEAN NOT NULL DEFAULT false,
    "eobi" BOOLEAN NOT NULL DEFAULT false,
    "accountId" UUID,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "payroll_components_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payroll_employees" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "externalCode" TEXT,
    "title" TEXT,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT,
    "fatherName" TEXT,
    "gender" TEXT NOT NULL,
    "dateOfBirth" DATE NOT NULL,
    "cnic" TEXT,
    "mobile" TEXT,
    "email" TEXT,
    "address" TEXT,
    "remarks" TEXT,
    "departmentId" UUID NOT NULL,
    "designationId" UUID NOT NULL,
    "netSalaryAccountId" UUID NOT NULL,
    "joiningDate" DATE NOT NULL,
    "payrollStartDate" DATE NOT NULL,
    "leavingDate" DATE,
    "status" "EmployeeStatus" NOT NULL DEFAULT 'ACTIVE',
    "lateAllowed" INTEGER NOT NULL DEFAULT 0,
    "lateRate" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "incomeTax" BOOLEAN NOT NULL DEFAULT true,
    "eobi" BOOLEAN NOT NULL DEFAULT false,
    "socialSecurity" BOOLEAN NOT NULL DEFAULT false,
    "providentFund" BOOLEAN NOT NULL DEFAULT false,
    "taxMonthlyOnly" BOOLEAN NOT NULL DEFAULT false,
    "ntn" TEXT,
    "eobiNumber" TEXT,
    "ssNumber" TEXT,
    "province" TEXT,
    "openingTaxDate" DATE,
    "openingTaxable" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "openingTax" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "paymentMethod" TEXT,
    "bankName" TEXT,
    "accountTitle" TEXT,
    "accountNumber" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payroll_employees_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payroll_employee_components" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "componentId" UUID NOT NULL,
    "unit" DECIMAL(14,4) NOT NULL DEFAULT 1,
    "rate" DECIMAL(14,4) NOT NULL,

    CONSTRAINT "payroll_employee_components_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payroll_tax_slabs" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "taxYear" INTEGER NOT NULL,
    "fromAmount" DECIMAL(14,2) NOT NULL,
    "toAmount" DECIMAL(14,2),
    "fixedTax" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "ratePercent" DECIMAL(7,4) NOT NULL,

    CONSTRAINT "payroll_tax_slabs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payroll_statutory_settings" (
    "companyId" UUID NOT NULL,
    "eobiWageBase" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "eobiEmployeeRate" DECIMAL(7,4) NOT NULL DEFAULT 0,
    "eobiEmployerRate" DECIMAL(7,4) NOT NULL DEFAULT 0,
    "pfEmployeeRate" DECIMAL(7,4) NOT NULL DEFAULT 0,
    "pfEmployerRate" DECIMAL(7,4) NOT NULL DEFAULT 0,
    "unpaidDayDivisor" INTEGER NOT NULL DEFAULT 30,

    CONSTRAINT "payroll_statutory_settings_pkey" PRIMARY KEY ("companyId")
);

-- CreateTable
CREATE TABLE "payroll_social_security" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "province" TEXT NOT NULL,
    "type" "SchemeType" NOT NULL DEFAULT 'FLAT_RATE',
    "active" BOOLEAN NOT NULL DEFAULT false,
    "employeeRate" DECIMAL(7,4) NOT NULL DEFAULT 0,
    "employerRate" DECIMAL(7,4) NOT NULL DEFAULT 0,
    "wageCeiling" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "employeeAmount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "employerAmount" DECIMAL(14,2) NOT NULL DEFAULT 0,

    CONSTRAINT "payroll_social_security_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payroll_advances" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "accountId" UUID NOT NULL,
    "bankAccountId" UUID NOT NULL,
    "transactionDate" DATE NOT NULL,
    "payrollDate" DATE NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "reference" TEXT,
    "description" TEXT,
    "recoveredRunId" UUID,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payroll_advances_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payroll_loans" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "reference" TEXT NOT NULL,
    "employeeId" UUID NOT NULL,
    "accountId" UUID NOT NULL,
    "loanDate" DATE NOT NULL,
    "startDate" DATE NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "alreadyRepaid" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "monthlyDeduction" DECIMAL(14,2) NOT NULL,
    "notes" TEXT,
    "status" "LoanStatus" NOT NULL DEFAULT 'ACTIVE',

    CONSTRAINT "payroll_loans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payroll_loan_repayments" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "loanId" UUID NOT NULL,
    "date" DATE NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "bankAccountId" UUID,
    "reference" TEXT,
    "description" TEXT,
    "runId" UUID,

    CONSTRAINT "payroll_loan_repayments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payroll_leave_entries" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "month" DATE NOT NULL,
    "recordDate" DATE NOT NULL,
    "unpaidDays" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "lateAllowed" INTEGER NOT NULL DEFAULT 0,
    "lateActual" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "payroll_leave_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payroll_runs" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "number" INTEGER NOT NULL,
    "month" DATE NOT NULL,
    "periodFrom" DATE NOT NULL,
    "periodTo" DATE NOT NULL,
    "taxYear" INTEGER NOT NULL,
    "status" "RunStatus" NOT NULL DEFAULT 'OPEN',
    "description" TEXT,
    "calculatedAt" TIMESTAMPTZ,
    "approvedAt" TIMESTAMPTZ,

    CONSTRAINT "payroll_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payroll_payslips" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "runId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "snapshot" JSONB NOT NULL,
    "earnings" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "deductions" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "employerCost" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "net" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "taxable" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "incomeTax" DECIMAL(14,2) NOT NULL DEFAULT 0,

    CONSTRAINT "payroll_payslips_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payroll_payslip_lines" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "payslipId" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "LineKind" NOT NULL,
    "unit" DECIMAL(14,4),
    "rate" DECIMAL(14,4),
    "amount" DECIMAL(14,2) NOT NULL,
    "accountId" UUID,
    "sourceId" UUID,
    "manual" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "payroll_payslip_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "failedLogins" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" TIMESTAMPTZ,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sessions" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "familyId" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMPTZ NOT NULL,
    "revokedAt" TIMESTAMPTZ,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "companies" (
    "id" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "module" "ModuleKey" NOT NULL,
    "name" TEXT NOT NULL,
    "nameKey" TEXT NOT NULL,
    "business" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "companies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "roles" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "permissions" TEXT[],

    CONSTRAINT "roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "memberships" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "userType" "UserType" NOT NULL DEFAULT 'USER',
    "roleId" UUID,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "memberships_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "userName" TEXT NOT NULL,
    "event" TEXT NOT NULL,
    "record" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "ip" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "payroll_departments_companyId_id_key" ON "payroll_departments"("companyId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "payroll_departments_companyId_code_key" ON "payroll_departments"("companyId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "payroll_departments_companyId_nameKey_key" ON "payroll_departments"("companyId", "nameKey");

-- CreateIndex
CREATE UNIQUE INDEX "payroll_designations_companyId_id_key" ON "payroll_designations"("companyId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "payroll_designations_companyId_code_key" ON "payroll_designations"("companyId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "payroll_designations_companyId_nameKey_key" ON "payroll_designations"("companyId", "nameKey");

-- CreateIndex
CREATE UNIQUE INDEX "payroll_accounts_companyId_id_key" ON "payroll_accounts"("companyId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "payroll_accounts_companyId_number_key" ON "payroll_accounts"("companyId", "number");

-- CreateIndex
CREATE UNIQUE INDEX "payroll_components_companyId_id_key" ON "payroll_components"("companyId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "payroll_components_companyId_code_key" ON "payroll_components"("companyId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "payroll_employees_companyId_id_key" ON "payroll_employees"("companyId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "payroll_employees_companyId_code_key" ON "payroll_employees"("companyId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "payroll_employee_components_companyId_employeeId_componentI_key" ON "payroll_employee_components"("companyId", "employeeId", "componentId");

-- CreateIndex
CREATE INDEX "payroll_tax_slabs_companyId_taxYear_idx" ON "payroll_tax_slabs"("companyId", "taxYear");

-- CreateIndex
CREATE UNIQUE INDEX "payroll_social_security_companyId_province_key" ON "payroll_social_security"("companyId", "province");

-- CreateIndex
CREATE INDEX "payroll_advances_companyId_payrollDate_idx" ON "payroll_advances"("companyId", "payrollDate");

-- CreateIndex
CREATE UNIQUE INDEX "payroll_loans_companyId_id_key" ON "payroll_loans"("companyId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "payroll_loans_companyId_reference_key" ON "payroll_loans"("companyId", "reference");

-- CreateIndex
CREATE INDEX "payroll_loan_repayments_companyId_loanId_idx" ON "payroll_loan_repayments"("companyId", "loanId");

-- CreateIndex
CREATE UNIQUE INDEX "payroll_leave_entries_companyId_employeeId_month_key" ON "payroll_leave_entries"("companyId", "employeeId", "month");

-- CreateIndex
CREATE UNIQUE INDEX "payroll_runs_companyId_id_key" ON "payroll_runs"("companyId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "payroll_runs_companyId_month_key" ON "payroll_runs"("companyId", "month");

-- CreateIndex
CREATE UNIQUE INDEX "payroll_runs_companyId_number_key" ON "payroll_runs"("companyId", "number");

-- CreateIndex
CREATE UNIQUE INDEX "payroll_payslips_companyId_id_key" ON "payroll_payslips"("companyId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "payroll_payslips_companyId_runId_employeeId_key" ON "payroll_payslips"("companyId", "runId", "employeeId");

-- CreateIndex
CREATE INDEX "payroll_payslip_lines_companyId_payslipId_idx" ON "payroll_payslip_lines"("companyId", "payslipId");

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "sessions_tokenHash_key" ON "sessions"("tokenHash");

-- CreateIndex
CREATE INDEX "sessions_familyId_idx" ON "sessions"("familyId");

-- CreateIndex
CREATE INDEX "sessions_userId_idx" ON "sessions"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "companies_ownerId_module_nameKey_key" ON "companies"("ownerId", "module", "nameKey");

-- CreateIndex
CREATE UNIQUE INDEX "roles_companyId_name_key" ON "roles"("companyId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "roles_companyId_id_key" ON "roles"("companyId", "id");

-- CreateIndex
CREATE INDEX "memberships_userId_idx" ON "memberships"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "memberships_companyId_userId_key" ON "memberships"("companyId", "userId");

-- CreateIndex
CREATE INDEX "audit_logs_companyId_createdAt_idx" ON "audit_logs"("companyId", "createdAt");

-- AddForeignKey
ALTER TABLE "payroll_components" ADD CONSTRAINT "payroll_components_companyId_accountId_fkey" FOREIGN KEY ("companyId", "accountId") REFERENCES "payroll_accounts"("companyId", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "payroll_employees" ADD CONSTRAINT "payroll_employees_companyId_departmentId_fkey" FOREIGN KEY ("companyId", "departmentId") REFERENCES "payroll_departments"("companyId", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "payroll_employees" ADD CONSTRAINT "payroll_employees_companyId_designationId_fkey" FOREIGN KEY ("companyId", "designationId") REFERENCES "payroll_designations"("companyId", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "payroll_employees" ADD CONSTRAINT "payroll_employees_companyId_netSalaryAccountId_fkey" FOREIGN KEY ("companyId", "netSalaryAccountId") REFERENCES "payroll_accounts"("companyId", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "payroll_employee_components" ADD CONSTRAINT "payroll_employee_components_companyId_employeeId_fkey" FOREIGN KEY ("companyId", "employeeId") REFERENCES "payroll_employees"("companyId", "id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "payroll_employee_components" ADD CONSTRAINT "payroll_employee_components_companyId_componentId_fkey" FOREIGN KEY ("companyId", "componentId") REFERENCES "payroll_components"("companyId", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "payroll_advances" ADD CONSTRAINT "payroll_advances_companyId_employeeId_fkey" FOREIGN KEY ("companyId", "employeeId") REFERENCES "payroll_employees"("companyId", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "payroll_loans" ADD CONSTRAINT "payroll_loans_companyId_employeeId_fkey" FOREIGN KEY ("companyId", "employeeId") REFERENCES "payroll_employees"("companyId", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "payroll_loan_repayments" ADD CONSTRAINT "payroll_loan_repayments_companyId_loanId_fkey" FOREIGN KEY ("companyId", "loanId") REFERENCES "payroll_loans"("companyId", "id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "payroll_leave_entries" ADD CONSTRAINT "payroll_leave_entries_companyId_employeeId_fkey" FOREIGN KEY ("companyId", "employeeId") REFERENCES "payroll_employees"("companyId", "id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "payroll_payslips" ADD CONSTRAINT "payroll_payslips_companyId_runId_fkey" FOREIGN KEY ("companyId", "runId") REFERENCES "payroll_runs"("companyId", "id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "payroll_payslips" ADD CONSTRAINT "payroll_payslips_companyId_employeeId_fkey" FOREIGN KEY ("companyId", "employeeId") REFERENCES "payroll_employees"("companyId", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "payroll_payslip_lines" ADD CONSTRAINT "payroll_payslip_lines_companyId_payslipId_fkey" FOREIGN KEY ("companyId", "payslipId") REFERENCES "payroll_payslips"("companyId", "id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "companies" ADD CONSTRAINT "companies_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "roles" ADD CONSTRAINT "roles_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "roles"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- One open payroll per company.
CREATE UNIQUE INDEX "payroll_runs_one_open" ON "payroll_runs" ("companyId") WHERE "status" = 'OPEN';

-- Restricted role used inside tenant transactions, so row-level security applies.
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'erp_app') THEN CREATE ROLE erp_app NOLOGIN; END IF;
END $$;
DO $$ BEGIN
  EXECUTE format('GRANT erp_app TO %I', current_user);
END $$;
GRANT USAGE ON SCHEMA public TO erp_app;

DO $$
DECLARE t text;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND (tablename LIKE 'payroll\_%' OR tablename = 'audit_logs')
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON %I USING ("companyId" = nullif(current_setting(''app.company_id'', true), '''')::uuid) WITH CHECK ("companyId" = nullif(current_setting(''app.company_id'', true), '''')::uuid)', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO erp_app', t);
  END LOOP;
END $$;

-- The audit trail is append only.
REVOKE UPDATE, DELETE ON "audit_logs" FROM erp_app;
GRANT SELECT, UPDATE ON "companies" TO erp_app;
