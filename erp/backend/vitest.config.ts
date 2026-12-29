import { defineConfig } from "vitest/config";

export default defineConfig({
  test: { include: ["payroll/tests/**/*.test.ts", "hr/tests/**/*.test.ts"], setupFiles: ["payroll/tests/setup.ts"], fileParallelism: false, testTimeout: 120_000, hookTimeout: 60_000 },
});
