-- PulseFlow-style sessions, 6-digit codes, and base roles with per-member overrides.
CREATE TYPE "MemberRole" AS ENUM ('OWNER', 'ADMIN', 'MANAGER', 'MEMBER', 'GUEST');

ALTER TABLE "email_tokens" ADD COLUMN "attempts" INTEGER NOT NULL DEFAULT 0, ADD COLUMN "otpHash" TEXT;
ALTER TABLE "sessions" ADD COLUMN "ipAddress" TEXT, ADD COLUMN "replacedByTokenHash" TEXT, ADD COLUMN "userAgent" TEXT;
ALTER TABLE "memberships"
  ADD COLUMN "baseRole" "MemberRole" NOT NULL DEFAULT 'GUEST',
  ADD COLUMN "deny" TEXT[] DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "grant" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- Keep everyone's access as it was: owners and admins stay, other users hold only their custom role.
UPDATE "memberships" SET "baseRole" = 'ADMIN' WHERE "userType" = 'ADMIN';
UPDATE "memberships" m SET "baseRole" = 'OWNER', "roleId" = NULL FROM "companies" c
  WHERE c."id" = m."companyId" AND c."ownerId" = m."userId";

ALTER TABLE "memberships" DROP COLUMN "userType";
DROP TYPE "UserType";
