import "dotenv/config";
import { defineConfig } from "prisma/config";

// ERP_DB_TARGET=test points every Prisma command at the test database.
const url =
  process.env.ERP_DB_TARGET === "test"
    ? process.env.TEST_DATABASE_URL || process.env.TEST_DATABASE_APP_URL
    : process.env.DATABASE_MIGRATION_URL || process.env.DATABASE_URL;

export default defineConfig({
  schema: "prisma/schema",
  migrations: { path: "prisma/migrations" },
  ...(url ? { datasource: { url } } : {}),
});
