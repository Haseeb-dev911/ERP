-- CreateEnum
CREATE TYPE "TokenKind" AS ENUM ('VERIFY', 'RESET', 'INVITE');

-- AlterTable
ALTER TABLE "memberships" ADD COLUMN     "allowedIps" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "payroll_components" ADD COLUMN     "medicalExempt" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "emailVerifiedAt" TIMESTAMPTZ,
ADD COLUMN     "mobile" TEXT;

-- CreateTable
CREATE TABLE "payroll_print_templates" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "settings" JSONB NOT NULL,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payroll_print_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payroll_signatures" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "image" BYTEA NOT NULL,
    "mime" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payroll_signatures_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payroll_logos" (
    "companyId" UUID NOT NULL,
    "image" BYTEA NOT NULL,
    "mime" TEXT NOT NULL,

    CONSTRAINT "payroll_logos_pkey" PRIMARY KEY ("companyId")
);

-- CreateTable
CREATE TABLE "email_tokens" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "kind" "TokenKind" NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMPTZ NOT NULL,
    "usedAt" TIMESTAMPTZ,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "email_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "payroll_print_templates_companyId_id_key" ON "payroll_print_templates"("companyId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "payroll_print_templates_companyId_name_key" ON "payroll_print_templates"("companyId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "payroll_signatures_companyId_id_key" ON "payroll_signatures"("companyId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "payroll_signatures_companyId_name_key" ON "payroll_signatures"("companyId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "email_tokens_tokenHash_key" ON "email_tokens"("tokenHash");

-- CreateIndex
CREATE INDEX "email_tokens_userId_kind_idx" ON "email_tokens"("userId", "kind");

-- AddForeignKey
ALTER TABLE "email_tokens" ADD CONSTRAINT "email_tokens_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Existing accounts predate email verification.
UPDATE "users" SET "emailVerifiedAt" = now() WHERE "emailVerifiedAt" IS NULL;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['payroll_print_templates', 'payroll_signatures', 'payroll_logos']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON %I USING ("companyId" = nullif(current_setting(''app.company_id'', true), '''')::uuid) WITH CHECK ("companyId" = nullif(current_setting(''app.company_id'', true), '''')::uuid)', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO erp_app', t);
  END LOOP;
END $$;
