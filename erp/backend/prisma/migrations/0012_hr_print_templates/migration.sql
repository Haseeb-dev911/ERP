-- Layouts of the six HR print documents. The payslip keeps payroll's own templates.
CREATE TABLE "hr_print_templates" (
  "id" UUID NOT NULL,
  "companyId" UUID NOT NULL,
  "document" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "settings" JSONB NOT NULL,
  "isDefault" BOOLEAN NOT NULL DEFAULT false,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "hr_print_templates_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "hr_print_templates_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "hr_print_templates_companyId_document_name_key" ON "hr_print_templates"("companyId", "document", "name");

ALTER TABLE "hr_print_templates" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "hr_print_templates"
  USING ("companyId" = nullif(current_setting('app.company_id', true), '')::uuid)
  WITH CHECK ("companyId" = nullif(current_setting('app.company_id', true), '')::uuid);
GRANT SELECT, INSERT, UPDATE, DELETE ON "hr_print_templates" TO erp_app;
