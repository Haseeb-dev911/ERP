-- One owner per company is the only user: members, roles and invitations are gone.
DELETE FROM "email_tokens" WHERE "kind" = 'INVITE';
-- AlterEnum
BEGIN;
CREATE TYPE "TokenKind_new" AS ENUM ('VERIFY', 'RESET');
ALTER TABLE "email_tokens" ALTER COLUMN "kind" TYPE "TokenKind_new" USING ("kind"::text::"TokenKind_new");
ALTER TYPE "TokenKind" RENAME TO "TokenKind_old";
ALTER TYPE "TokenKind_new" RENAME TO "TokenKind";
DROP TYPE "public"."TokenKind_old";
COMMIT;

-- DropForeignKey
ALTER TABLE "memberships" DROP CONSTRAINT "memberships_companyId_fkey";

-- DropForeignKey
ALTER TABLE "memberships" DROP CONSTRAINT "memberships_roleId_fkey";

-- DropForeignKey
ALTER TABLE "memberships" DROP CONSTRAINT "memberships_userId_fkey";

-- DropForeignKey
ALTER TABLE "roles" DROP CONSTRAINT "roles_companyId_fkey";

-- DropTable
DROP TABLE "memberships";

-- DropTable
DROP TABLE "roles";

-- DropEnum
DROP TYPE "MemberRole";

