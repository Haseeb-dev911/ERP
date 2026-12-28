import { afterAll, beforeAll, expect, it } from "vitest";
import { cleanUp, signUp, start } from "./helpers";

// pg prints each deprecation only once per process, so this check has its own file and listens
// before the first query.
const warnings: string[] = [];
const onWarning = (warning: Error) => warnings.push(warning.message);
process.on("warning", onWarning);

beforeAll(start);
afterAll(async () => {
  process.off("warning", onWarning);
  await cleanUp();
});

it("never overlaps queries on the single connection of a tenant transaction", async () => {
  const a = await signUp();
  const first = async (path: string) => (await a.get(path).expect(200)).body.data[0].id as string;
  const basic = ((await a.get("/components").expect(200)).body.data as { id: string; code: string }[]).find((c) => c.code === "E001")!;
  const employee = (await a.post("/employees", {
    firstName: "Sara", gender: "Female", dateOfBirth: "1992-02-29", departmentId: await first("/departments"),
    designationId: await first("/designations"), netSalaryAccountId: await first("/accounts"), joiningDate: "2026-07-01",
    payrollStartDate: "2026-07-01", status: "ACTIVE",
    incomeTax: false, eobi: false, socialSecurity: false, providentFund: false, taxMonthlyOnly: false, components: [{ componentId: basic.id, unit: "1", rate: "30000" }],
  }).expect(201)).body.data;

  // Several relations in one query: Prisma asks for them all at once.
  const read = (await a.get(`/employees/${employee.id}`).expect(200)).body.data;
  expect(read).toMatchObject({ id: employee.id, components: [{ component: { code: "E001" } }] });
  expect(read.department.id).toBeDefined();
  expect(read.designation.id).toBeDefined();

  await new Promise((resolve) => setImmediate(resolve)); // warnings are emitted on the next tick
  expect(warnings.filter((w) => w.includes("already executing a query"))).toEqual([]);
});
