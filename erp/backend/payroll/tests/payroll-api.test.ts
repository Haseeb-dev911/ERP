import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { app, cleanUp, signUp, start } from "./helpers";

beforeAll(start);
afterAll(cleanUp);

describe("payroll API", () => {
  let a: Awaited<ReturnType<typeof signUp>>;
  let employeeId = "";
  let runId = "";

  beforeAll(async () => {
    a = await signUp();
  });

  it("rejects anonymous access and missing CSRF tokens", async () => {
    await request(app).get(a.root + "/employees").expect(401);
    await a.agent.post(a.root + "/departments").send({ name: "X" }).expect(403);
  });

  it("seeds defaults and refuses a duplicate company name", async () => {
    expect((await a.get("/departments").expect(200)).body.data).toHaveLength(5);
    expect((await a.get("/accounts").expect(200)).body.data).toHaveLength(13);
    await a.agent.post("/api/v1/companies").set("x-csrf-token", a.csrf).send({ name: "ARZEN" }).expect(409);
  });

  it("creates an employee, rates and a loan", async () => {
    const [dept] = (await a.get("/departments")).body.data;
    const [desig] = (await a.get("/designations")).body.data;
    const net = (await a.get("/accounts")).body.data.find((x: { number: string }) => x.number === "1008");
    const basic = (await a.get("/components")).body.data.find((x: { code: string }) => x.code === "E001");
    const body = {
      firstName: "Ali", gender: "Male", dateOfBirth: "1990-01-01", departmentId: dept.id, designationId: desig.id,
      netSalaryAccountId: net.id, joiningDate: "2026-07-01", payrollStartDate: "2026-07-01", status: "ACTIVE",
      incomeTax: true, eobi: true, socialSecurity: false, providentFund: false, taxMonthlyOnly: false,
      components: [{ componentId: basic.id, unit: "1", rate: "90000" }],
    };
    employeeId = (await a.post("/employees", body).expect(201)).body.data.id;
    await a.put("/rates/statutory", { eobiWageBase: "40000", eobiEmployeeRate: "1", eobiEmployerRate: "5", pfEmployeeRate: "0", pfEmployerRate: "0", unpaidDayDivisor: 30 }).expect(200);
    await a.put("/rates/tax-slabs", { taxYear: 2026, slabs: [
      { fromAmount: "0", toAmount: "600000", fixedTax: "0", ratePercent: "0" },
      { fromAmount: "600000", toAmount: "", fixedTax: "0", ratePercent: "5" },
    ] }).expect(200);
    const loanAccount = (await a.get("/accounts")).body.data.find((x: { number: string }) => x.number === "1009");
    await a.post("/loans", { employeeId, accountId: loanAccount.id, loanDate: "2026-07-01", startDate: "2026-07-01", amount: "900", alreadyRepaid: "100", monthlyDeduction: "800" }).expect(201);
  });

  it("runs payroll: calculate, approve, journal, reopen", async () => {
    runId = (await a.post("/runs", { month: "2026-07" }).expect(201)).body.data.id;
    await a.post("/runs", { month: "2026-08" }).expect(409);
    await a.post(`/runs/${runId}/employees`, { employeeIds: [employeeId] }).expect(201);
    await a.post(`/runs/${runId}/approve`).expect(409);
    await a.post(`/runs/${runId}/calculate`).expect(200);

    const run = (await a.get(`/runs/${runId}`).expect(200)).body.data;
    // 90000 - 2000 tax - 400 EOBI - 800 loan
    expect(run).toMatchObject({ earnings: "90000.00", deductions: "3200.00", employerCost: "2000.00", net: "86800.00" });

    await a.post(`/runs/${runId}/approve`).expect(200);
    await a.post(`/runs/${runId}/approve`).expect(409);
    let [loan] = (await a.get("/loans")).body.data;
    expect(loan).toMatchObject({ balance: "0.00", status: "CLOSED" });

    const csv = (await a.get(`/runs/${runId}/journal`).expect(200)).text.split("\r\n").slice(1).map((r) => r.split(","));
    const column = (i: number) => csv.reduce((s, r) => s + Number(r[i]), 0);
    expect(column(2)).toBeCloseTo(column(3), 2);

    await a.post(`/runs/${runId}/reopen`).expect(200);
    [loan] = (await a.get("/loans")).body.data;
    expect(loan).toMatchObject({ balance: "800.00", status: "ACTIVE" });
  });

  it("isolates companies", async () => {
    const b = await signUp();
    await b.get(`/runs/${runId}`).expect(404);
    await b.get(`/employees/${employeeId}`).expect(404);
    await b.agent.get(a.root + "/employees").expect(404);
    // A's employee cannot be referenced from B's company.
    await b.post("/runs", { month: "2026-07" }).expect(201);
    const bRun = (await b.get("/runs")).body.data[0].id;
    await b.post(`/runs/${bRun}/employees`, { employeeIds: [employeeId] }).expect(400);
    // Row-level security hides other tenants even without a WHERE clause.
    const { withTenant } = await import("../../src/database/prisma");
    const seen = await withTenant(b.companyId, (tx) => tx.employee.findMany());
    expect(seen).toHaveLength(0);
  });
});
