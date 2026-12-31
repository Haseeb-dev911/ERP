-- Leave adjustments become a ledger: what kind each entry is, the balance it was posted on, and
-- when carried days lapse. Existing entries were all entered by hand.

CREATE TYPE "HrAdjustmentKind" AS ENUM ('MANUAL', 'JOINING', 'TERMINATION', 'SWAP', 'CARRY_FORWARD');

ALTER TABLE "hr_leave_adjustments"
  ADD COLUMN "kind" "HrAdjustmentKind" NOT NULL DEFAULT 'MANUAL',
  ADD COLUMN "balanceBefore" DECIMAL(7,2),
  ADD COLUMN "expiresOn" DATE;

-- A calculated entry exists once for an employee, period and leave type, so it cannot be posted twice.
CREATE UNIQUE INDEX "hr_leave_adjustments_calculated_once"
  ON "hr_leave_adjustments" ("companyId", "employeeId", "periodId", "category", "kind")
  WHERE "kind" <> 'MANUAL';
