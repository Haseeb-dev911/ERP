import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cache, createCache } from "../../src/infrastructure/cache/cache.service";
import { calculate, type EngineInput } from "../src/modules/runs/engine";
import { cleanUp, prisma, signUp, start } from "./helpers";

type Company = Awaited<ReturnType<typeof signUp>>;
let a: Company;
let b: Company;
let ids: { department: string; designation: string; net: string; basic: string; rent: string };

beforeAll(async () => {
  await start();
  await cache.ready();
  a = await signUp();
  b = await signUp();
  const list = async (path: string) => (await a.get(path).expect(200)).body.data as Record<string, string>[];
  await a.post("/components", { kind: "EARNING", name: "House Rent", accountId: (await list("/accounts"))[0]!.id, incomeTax: true }).expect(201);
  const components = await list("/components");
  ids = {
    department: (await list("/departments"))[0]!.id!,
    designation: (await list("/designations"))[0]!.id!,
    net: (await list("/accounts")).find((x) => x.number === "1008")!.id!,
    basic: components.find((x) => x.code === "E001")!.id!,
    rent: components.find((x) => x.name === "House Rent")!.id!,
  };
});
afterAll(cleanUp);

const employee = (over: object = {}) => ({
  firstName: "Sara", gender: "Female", dateOfBirth: "1992-02-29", departmentId: ids.department, designationId: ids.designation,
  netSalaryAccountId: ids.net, joiningDate: "2026-07-01", payrollStartDate: "2026-07-01", status: "ACTIVE",
  incomeTax: false, eobi: false, socialSecurity: false, providentFund: false, taxMonthlyOnly: false,
  components: [{ componentId: ids.basic, unit: "1", rate: "30000" }, { componentId: ids.rent, unit: "1", rate: "10000" }], ...over,
});
const fieldsOf = (res: { body: { errors: { field: string; message: string }[] } }) => res.body.errors.map((e) => e.field);

describe("employee validation", () => {
  it("reports each empty field once", async () => {
    const res = await a.post("/employees", employee({ firstName: "", dateOfBirth: "", joiningDate: "", payrollStartDate: "" })).expect(400);
    expect(fieldsOf(res).sort()).toEqual(["dateOfBirth", "firstName", "joiningDate", "payrollStartDate"]);
  });

  it("rejects impossible and future dates of birth", async () => {
    for (const dateOfBirth of ["2999-01-01", "1991-02-29"]) {
      const res = await a.post("/employees", employee({ dateOfBirth })).expect(400);
      expect(fieldsOf(res)).toEqual(["dateOfBirth"]);
    }
  });

  it("accepts only listed titles and stores their spelling", async () => {
    await a.post("/employees", employee({ title: "Sir" })).expect(400);
    const saved = (await a.post("/employees", employee({ title: "dr" })).expect(201)).body.data;
    expect(saved.title).toBe("Dr.");
    await a.del(`/employees/${saved.id}`).expect(200);
  });

  it("rejects negative or over-precise late rates and names the salary line at fault", async () => {
    expect(fieldsOf(await a.post("/employees", employee({ lateRate: "-5" })).expect(400))).toEqual(["lateRate"]);
    expect(fieldsOf(await a.post("/employees", employee({ lateRate: "1.005" })).expect(400))).toEqual(["lateRate"]);
    const bad = employee({ components: [{ componentId: ids.basic, unit: "1", rate: "1" }, { componentId: "", unit: "1", rate: "" }] });
    expect(fieldsOf(await a.post("/employees", bad).expect(400)).sort()).toEqual(["components.1.componentId", "components.1.rate"]);
    const twice = employee({ components: [{ componentId: ids.basic, unit: "1", rate: "1" }, { componentId: ids.basic, unit: "1", rate: "2" }] });
    expect(fieldsOf(await a.post("/employees", twice).expect(400))).toEqual(["components.1.componentId"]);
  });

  it("puts duplicate values under their field", async () => {
    const res = await a.post("/accounts", { number: "1008", name: "Again" }).expect(409);
    expect(fieldsOf(res)).toEqual(["number"]);
    const department = (await a.get("/departments")).body.data[0].name;
    expect(fieldsOf(await a.post("/departments", { name: department }).expect(409))).toEqual(["name"]);
  });
});

describe("salary components and late arrivals", () => {
  it("saves every component, returns them for editing and pays them, deducting each extra late once", async () => {
    const saved = (await a.post("/employees", employee({ lateAllowed: "2", lateRate: "500" })).expect(201)).body.data;
    const read = (await a.get(`/employees/${saved.id}`).expect(200)).body.data;
    expect(read.components.map((c: { componentId: string; rate: string }) => [c.componentId, Number(c.rate)]).sort())
      .toEqual([[ids.basic, 30000], [ids.rent, 10000]].sort());
    expect(read.lateRate).toBe("500");

    await a.post("/leaves", { month: "2026-07", recordDate: "2026-07-31", rows: [{ employeeId: saved.id, unpaidDays: "0", lateAllowed: 2, lateActual: 5 }] }).expect(201);
    const runId = (await a.post("/runs", { month: "2026-07" }).expect(201)).body.data.id;
    await a.post(`/runs/${runId}/employees`, { employeeIds: [saved.id] }).expect(201);
    const payslip = async () => (await a.get(`/runs/${runId}`).expect(200)).body.data.payslips[0];
    const lates = (slip: { lines: { code: string }[] }) => slip.lines.filter((l) => l.code === "S009");

    // Calculating twice must not add a second line.
    await a.post(`/runs/${runId}/calculate`).expect(200);
    await a.post(`/runs/${runId}/calculate`).expect(200);
    let slip = await payslip();
    // 5 late arrivals, 2 allowed: 3 x 500. Above 3% of 40,000, so warned about but not reduced.
    expect(lates(slip)).toHaveLength(1);
    expect(lates(slip)[0]).toMatchObject({ amount: "1500", unit: "3", rate: "500" });
    expect(slip).toMatchObject({ earnings: "40000", deductions: "1500", net: "38500" });
    expect(slip.snapshot.warnings.join(" ")).toContain("3%");

    // A new rate marks the open payroll stale and is used on the next calculation.
    await a.put(`/employees/${saved.id}`, employee({ lateAllowed: "2", lateRate: "200" })).expect(200);
    await a.post(`/runs/${runId}/approve`).expect(409);
    await a.post(`/runs/${runId}/calculate`).expect(200);
    slip = await payslip();
    expect(lates(slip)[0]).toMatchObject({ amount: "600" });
    await a.post(`/runs/${runId}/approve`).expect(200);
    expect((await payslip()).net).toBe("39400");
  });

  it("deducts nothing within the allowance", () => {
    const none = { incomeTax: false, socialSecurity: false, eobi: false };
    const input: EngineInput = {
      lines: [{ kind: "EARNING", amount: "40000", ...none, preTax: false, basic: true }],
      employee: { ...none, providentFund: false, taxMonthlyOnly: false, lateRate: "500" },
      attendance: { unpaidDays: 0, lateAllowed: 3, lateActual: 3 },
      settings: { unpaidDayDivisor: 30, eobiWageBase: 0, eobiEmployeeRate: 0, eobiEmployerRate: 0, pfEmployeeRate: 0, pfEmployerRate: 0 },
      reductions: { unpaid: none, late: none }, scheme: null, tax: { slabs: [], monthsRemaining: 1, priorTaxable: 0, priorTax: 0 }, loans: [], advances: [],
    };
    expect(calculate(input).lines).toEqual([]);
  });
});

describe("caching", () => {
  it("serves cached lists until something is written, separately per company", async (test) => {
    if (!cache.isUp()) test.skip();
    const names = async (c: Company) => ((await c.get("/departments").expect(200)).body.data as { name: string }[]).map((d) => d.name);
    await a.post("/departments", { name: "Only in A" }).expect(201);
    expect(await names(a)).toContain("Only in A");
    expect(await names(b)).not.toContain("Only in A");

    // A change made behind the API's back is not seen: proof the list came from the cache.
    const row = (await prisma.department.findFirst({ where: { companyId: a.companyId, name: "Only in A" } }))!;
    await prisma.department.update({ where: { id: row.id }, data: { name: "Renamed directly" } });
    expect(await names(a)).toContain("Only in A");

    // Any write through the API drops it, and the other company's entry is untouched.
    await a.patch(`/departments/${row.id}`, { name: "Renamed again" }).expect(200);
    expect(await names(a)).toContain("Renamed again");
    expect(await names(b)).toHaveLength(5);

    // Another company's id gets nothing, cached or not.
    await b.agent.get(a.root + "/departments").expect(404);
  });

  it("shows a new company at once", async () => {
    const list = async () => (await a.agent.get("/api/v1/companies").expect(200)).body.data as { name: string }[];
    await list();
    await a.agent.post("/api/v1/companies").set("x-csrf-token", a.csrf).send({ name: "Second Co" }).expect(201);
    expect((await list()).map((c) => c.name)).toContain("Second Co");
  });

  it("reads from the source when Redis is missing or unreachable", async () => {
    for (const offline of [createCache(undefined), createCache("redis://127.0.0.1:1")]) {
      await offline.ready();
      let loads = 0;
      const load = async () => ++loads;
      expect(await offline.wrap("s", "k", 60, load)).toBe(1);
      expect(await offline.wrap("s", "k", 60, load)).toBe(2);
      await offline.invalidate("s");
      await offline.close();
    }
  });

  it("forgets entries after reconnecting, since writes may have been missed", async (test) => {
    if (!cache.isUp()) test.skip();
    const first = createCache(process.env.REDIS_URL, "erp:test:reconnect");
    await first.ready();
    await first.wrap("s", "k", 60, async () => "old");
    expect(await first.wrap("s", "k", 60, async () => "new")).toBe("old");
    const second = createCache(process.env.REDIS_URL, "erp:test:reconnect");
    await second.ready();
    expect(await second.wrap("s", "k", 60, async () => "new")).toBe("new");
    await Promise.all([first.close(), second.close()]);
  });
});
