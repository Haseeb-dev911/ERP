-- In-app notifications, one row per recipient. The key stops the same event being told twice.
CREATE TABLE "hr_notifications" (
  "id" UUID NOT NULL,
  "companyId" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "kind" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "dedupeKey" TEXT NOT NULL,
  "readAt" TIMESTAMPTZ,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "hr_notifications_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "hr_notifications_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "hr_notifications_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "hr_notifications_companyId_userId_dedupeKey_key" ON "hr_notifications"("companyId", "userId", "dedupeKey");
CREATE INDEX "hr_notifications_companyId_userId_createdAt_idx" ON "hr_notifications"("companyId", "userId", "createdAt");

ALTER TABLE "hr_notifications" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "hr_notifications"
  USING ("companyId" = nullif(current_setting('app.company_id', true), '')::uuid)
  WITH CHECK ("companyId" = nullif(current_setting('app.company_id', true), '')::uuid);
GRANT SELECT, INSERT, UPDATE, DELETE ON "hr_notifications" TO erp_app;
