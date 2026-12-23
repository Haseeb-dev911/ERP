import "dotenv/config";
import { spawnSync } from "node:child_process";

// Applies committed migrations. `--test` targets the test database.
const test = process.argv.includes("--test");
const result = spawnSync("npx prisma migrate deploy", {
  stdio: "inherit",
  shell: true,
  env: { ...process.env, ERP_DB_TARGET: test ? "test" : "" },
});
process.exit(result.status ?? 1);
