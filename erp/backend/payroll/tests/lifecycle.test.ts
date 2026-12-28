import ExcelJS from "exceljs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cleanUp, signUp, start } from "./helpers";

type Company = Awaited<ReturnType<typeof signUp>>;
type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
let a: Company;
let b: Company;
let ids: { department: string; designation: string; net: string; bank: string; basic: string; bonus: string };
let sara: Row;
let omar: Row;

const list = async (c: Company, path: string) => (await c.get(path).expect(200)).body.data as Row[];
const person = (firstName: string, rate: string, over: object = {}) => ({
  firstName, gender: "Female", dateOfBirth: "1990-01-01", departmentId: ids.department, designationId: ids.designation,
  netSalaryAccountId: ids.net, joiningDate: "2026-01-01", payrollStartDate: "2026-01-01", status: "ACTIVE",
  incomeTax: false, eobi: false, socialSecurity: false, providentFund: false, taxMonthlyOnly: false,
  components: [{ componentId: ids.basic, unit: "1", rate }], ...over,
});
const hire = async (c: Company, body: object) => (await c.post("/employees", body).expect(201)).body.data as Row;
const newRun = async (c: Company, month: string) => (await c.post("/runs", { month }).expect(201)).body.data.id as string;
const run = async (id: string) => (await a.get(`/runs/${id}`).expect(200)).body.data as Row;
const slipOf = (r: Row, employee: Row) => r.payslips.find((p: Row) => p.employeeId === employee.id) as Row;
const codes = (slip: Row) => slip.lines.map((l: Row) => `${l.code}:${l.kind[0]}`).sort();
const permanent = async () =>
  (await a.get(`/employees/${sara.id}`).expect(200)).body.data.components.map((c: Row) => [c.componentId, c.unit, c.rate]);
const csv = (text: string) => ({ fileName: "values.csv", data: Buffer.from(text).toString("base64") });

beforeAll(async () => {
  await start();
  a = await signUp();
  b = await signUp();
  const accounts = await list(a, "/accounts");
  await a.post("/components", { kind: "EARNING", name: "Bonus", accountId: accounts[0]!.id, incomeTax: true }).expect(201);
  const components = await list(a, "/components");
  ids = {
    department: (await list(a, "/departments"))[0]!.id,
    designation: (await list(a, "/designations"))[0]!.id,
    net: accounts.find((x) => x.number === "1008")!.id,
    bank: accounts.find((x) => x.isBank)!.id,
    basic: components.find((x) => x.code === "E001")!.id,
    bonus: components.find((x) => x.name === "Bonus")!.id,
  };
  sara = await hire(a, person("Sara", "200000", { incomeTax: true, eobi: true }));
  omar = await hire(a, person("Omar", "50000"));
});
afterAll(cleanUp);

describe("departments and designations", () => {
  it("are separate records", async () => {
    await a.post("/departments", { name: "Developer Team" }).expect(201);
    expect((await list(a, "/designations")).map((d) => d.name)).not.toContain("Developer Team");
    await a.post("/designations", { name: "Release Captain" }).expect(201);
    expect((await list(a, "/departments")).map((d) => d.name)).not.toContain("Release Captain");
    await a.post("/employees", person("Wrong", "1", { departmentId: ids.designation })).expect(400);
  });
});

describe("payroll lifecycle", () => {
  let id: string;

  it("creates without a description and allows one open payroll, even for simultaneous requests", async () => {
    const both = await Promise.all([a.post("/runs", { month: "2026-08" }), a.post("/runs", { month: "2026-09" })]);
    expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(both.find((r) => r.status === 409)!.body.message).toBe("Another payroll is open, first approve to create new payroll.");
    await a.del(`/runs/${both.find((r) => r.status === 201)!.body.data.id}`).expect(200);

    id = (await a.post("/runs", { month: "2026-08", description: "" }).expect(201)).body.data.id;
    expect(await run(id)).toMatchObject({
      description: null, taxYear: 2026, periodFrom: expect.stringMatching(/^2026-08-01/), periodTo: expect.stringMatching(/^2026-08-31/),
    });
    await a.post(`/runs/${id}/approve`).expect(409); // no employees
  });

  it("adds only eligible employees of this company, once, without touching their salary", async () => {
    const later = await hire(a, person("Later", "1000", { payrollStartDate: "2026-09-01" }));
    const gone = await hire(a, person("Gone", "1000", { status: "INACTIVE", leavingDate: "2026-07-31" }));
    const names = (await list(a, `/runs/${id}/eligible`)).map((e) => e.firstName).sort();
    expect(names).toEqual(["Omar", "Sara"]);
    for (const employeeId of [later.id, gone.id, "00000000-0000-4000-8000-000000000000"]) {
      await a.post(`/runs/${id}/employees`, { employeeIds: [employeeId] }).expect(400);
    }
    const before = await permanent();
    await a.post(`/runs/${id}/employees`, { employeeIds: [sara.id, omar.id] }).expect(201);
    await a.post(`/runs/${id}/employees`, { employeeIds: [sara.id] }).expect(400);
    const current = await run(id);
    expect(current.employees).toBe(2);
    expect(slipOf(current, sara)).toMatchObject({ earnings: "200000", net: "200000" });
    expect(await permanent()).toEqual(before);
  });

  it("adds, updates and deletes payroll components in bulk, leaving salaries alone", async () => {
    const bulk = (body: object) => a.post(`/runs/${id}/components/bulk`, { componentId: ids.bonus, employeeIds: [sara.id, omar.id], ...body });
    const before = await permanent();
    await bulk({ action: "add", unit: "1", rate: "1000", values: { [omar.id]: { unit: "2", rate: "750" } } }).expect(200);
    let current = await run(id);
    expect(slipOf(current, sara).earnings).toBe("201000");
    expect(slipOf(current, omar).earnings).toBe("51500");
    await bulk({ action: "update", unit: "1", rate: "2000" }).expect(200);
    expect(slipOf(await run(id), omar).earnings).toBe("52000");
    await bulk({ action: "delete" }).expect(200);
    current = await run(id);
    expect(current.earnings).toBe("250000.00");
    await bulk({ action: "delete", componentId: ids.basic }).expect(400);
    await bulk({ action: "add" }).expect(400);
    await a.post(`/runs/${id}/components/bulk`, { action: "add", componentId: ids.bonus, unit: "1", rate: "1", employeeIds: ["00000000-0000-4000-8000-000000000000"] }).expect(400);
    expect(await permanent()).toEqual(before);
  });

  it("imports component values from the template as CSV and Excel, all or nothing", async () => {
    const template = await a.get(`/runs/${id}/components/template?componentIds=${ids.bonus}`)
      .buffer(true).parse((res, done) => {
        const parts: Buffer[] = [];
        res.on("data", (d: Buffer) => parts.push(d));
        res.on("end", () => done(null, Buffer.concat(parts)));
      }).expect(200);
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(template.body);
    const sheet = book.worksheets[0]!;
    expect(sheet.actualRowCount).toBe(3); // the header and this payroll's two employees
    const header = String(sheet.getRow(1).getCell(3).value);
    sheet.getRow(2).getCell(3).value = 500;
    const xlsx = Buffer.from(await book.xlsx.writeBuffer()).toString("base64");
    const send = (body: object) => a.post(`/runs/${id}/components/import`, body);
    await send({ fileName: "values.xlsx", data: xlsx }).expect(200);
    expect((await run(id)).earnings).toBe("250500.00");

    const head = `Employee Code,Employee Name,${header}`;
    await send(csv(`${head}\n${omar.code},Omar,300`)).expect(200);
    expect((await run(id)).earnings).toBe("250800.00");

    for (const rows of [`${omar.code},Omar,abc`, `EMP9999,Nobody,1`, `${omar.code},Omar,1\n${omar.code},Omar,2`]) {
      expect((await send(csv(`${head}\n${rows}`)).expect(400)).body.message).toContain("Row");
    }
    await send(csv(`${head},${header}\n${omar.code},Omar,1,2`)).expect(400);
    await send(csv(`${head}\n${"X,Y,1\n".repeat(5001)}`)).expect(400);
    await send({ fileName: "big.csv", data: Buffer.alloc(2 * 1024 * 1024 + 1, "a").toString("base64") }).expect(400);
    await send({ fileName: "values.pdf", data: xlsx }).expect(400);
    expect((await run(id)).earnings).toBe("250800.00");
  });

  it("calculates, removes and recalculates without duplicates", async () => {
    await a.post(`/runs/${id}/approve`).expect(409); // not calculated
    await a.post(`/runs/${id}/calculate`).expect(200);
    const first = await run(id);
    await a.post(`/runs/${id}/calculate`).expect(200);
    const again = await run(id);
    const slip = slipOf(again, sara);
    expect(codes(slip)).toEqual(codes(slipOf(first, sara)));
    expect(codes(slip)).toEqual(["E001:E", expect.stringMatching(/:E$/), "S001:D", "S003:D", "S003:E"]);

    const statutory = (await a.get("/rates/statutory").expect(200)).body.data as Row;
    const eobi = (rate: string) => (Number(statutory.eobiWageBase) * Number(rate)) / 100;
    const amount = (code: string, kind: string) => Number(slip.lines.find((l: Row) => l.code === code && l.kind === kind).amount);
    expect(amount("S003", "DEDUCTION")).toBe(eobi(statutory.eobiEmployeeRate));
    expect(amount("S003", "EMPLOYER")).toBe(eobi(statutory.eobiEmployerRate));
    expect(amount("S001", "DEDUCTION")).toBeGreaterThan(0);
    expect(Number(slip.earnings)).toBe(200500);
    expect(Number(slip.deductions)).toBe(amount("S001", "DEDUCTION") + amount("S003", "DEDUCTION"));
    expect(Number(slip.employerCost)).toBe(amount("S003", "EMPLOYER"));
    expect(Number(slip.net)).toBe(Number(slip.earnings) - Number(slip.deductions));
    expect(Number(again.net)).toBe(Number(again.earnings) - Number(again.deductions));

    await a.del(`/runs/${id}/calculation`).expect(200);
    const removed = await run(id);
    expect(removed.calculatedAt).toBeNull();
    expect(removed).toMatchObject({ deductions: "0.00", employerCost: "0.00", net: removed.earnings });
    await a.del(`/runs/${id}/calculation`).expect(409);
    await a.post(`/runs/${id}/calculate`).expect(200);
    expect((await run(id)).deductions).toBe(again.deductions);
  });

  it("drops the calculation when a component changes", async () => {
    await a.post(`/runs/${id}/components/bulk`, { action: "delete", componentId: ids.bonus, employeeIds: [omar.id] }).expect(200);
    const current = await run(id);
    expect(current).toMatchObject({ calculatedAt: null, deductions: "0.00", employerCost: "0.00" });
  });

  it("refuses to approve negative or incomplete payrolls", async () => {
    const slip = slipOf(await run(id), omar);
    const deduction = (await a.post("/components", { kind: "DEDUCTION", name: "Recovery", deductionType: "POST_TAX", accountId: ids.net }).expect(201)).body.data;
    await a.post(`/runs/${id}/payslips/${slip.id}/lines`, { componentId: deduction.id, unit: "1", rate: "60000" }).expect(201);
    await a.post(`/runs/${id}/calculate`).expect(200);
    expect((await a.post(`/runs/${id}/approve`).expect(409)).body.message).toContain("Omar");
    const line = slipOf(await run(id), omar).lines.find((l: Row) => l.name === "Recovery");
    await a.del(`/runs/${id}/lines/${line.id}`).expect(200);

    // Social security is on for a province with no active scheme: that deduction cannot be worked out.
    const off = (await list(a, "/rates/social-security")).find((x) => !x.active)!.province as string;
    await a.put(`/employees/${omar.id}`, person("Omar", "50000", { socialSecurity: true, province: off })).expect(200);
    await a.post(`/runs/${id}/calculate`).expect(200);
    expect((await a.post(`/runs/${id}/approve`).expect(409)).body.message).toContain("incomplete");
    await a.put(`/employees/${omar.id}`, person("Omar", "50000")).expect(200);
  });

  it("approves once, locks the payroll, and reopens with loan and advance balances restored", async () => {
    const loan = (amount: string) => ({ employeeId: omar.id, accountId: ids.net, loanDate: "2026-08-01", startDate: "2026-08-01", amount, alreadyRepaid: "0", monthlyDeduction: "1000" });
    await a.post("/loans", loan("1000")).expect(201); // paid off by this payroll
    await a.post("/loans", loan("5000")).expect(201); // closed by hand afterwards
    await a.post("/advances", { bankAccountId: ids.bank, transactionDate: "2026-08-02", payrollDate: "2026-08-15", rows: [{ employeeId: omar.id, accountId: ids.net, amount: "700" }] }).expect(201);
    await a.post(`/runs/${id}/calculate`).expect(200);
    const results = await Promise.all([a.post(`/runs/${id}/approve`), a.post(`/runs/${id}/approve`)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);

    const loans = async () => (await list(a, "/loans")).map((l) => [Number(l.amount), l.status, Number(l.balance)]).sort();
    expect(await loans()).toEqual([[1000, "CLOSED", 0], [5000, "ACTIVE", 4000]]);
    expect((await list(a, "/advances"))[0]!.recoveredRunId).toBe(id);
    await a.del(`/runs/${id}`).expect(409);
    await a.post(`/runs/${id}/calculate`).expect(409);
    await a.del(`/runs/${id}/calculation`).expect(409);
    await a.post(`/runs/${id}/components/bulk`, { action: "add", componentId: ids.bonus, unit: "1", rate: "1", employeeIds: [omar.id] }).expect(409);
    expect((await run(id)).canReopen).toBe(true);

    const big = (await list(a, "/loans")).find((l) => Number(l.amount) === 5000)!;
    await a.post(`/loans/${big.id}/close`).expect(200);
    await a.post(`/runs/${id}/reopen`).expect(200);
    await a.post(`/runs/${id}/reopen`).expect(409);
    expect(await loans()).toEqual([[1000, "ACTIVE", 1000], [5000, "CLOSED", 5000]]);
    expect((await list(a, "/advances"))[0]!.recoveredRunId).toBeNull();

    await a.post(`/runs/${id}/calculate`).expect(200);
    await a.post(`/runs/${id}/approve`).expect(200);
    const next = await newRun(a, "2026-09");
    expect((await run(id)).canReopen).toBe(false);
    await a.post(`/runs/${id}/reopen`).expect(409);
    await a.del(`/runs/${next}`).expect(200);

    const pages = await Promise.all([1, 2, 3, 4].map((page) => a.get(`/logs?page=${page}`).expect(200)));
    const summaries = pages.flatMap((r) => r.body.data.items as Row[]).map((l) => l.summary).join("|");
    for (const text of ["Created payroll", "Added 2 employee(s)", "Bulk add", "Imported", "Calculated payroll deductions", "Removed calculated deductions", "Approved payroll", "Reopened payroll", "Deleted payroll"]) {
      expect(summaries).toContain(text);
    }
  });

  it("is closed to other companies", async () => {
    const slip = (await run(id)).payslips[0] as Row;
    for (const root of [b.root, a.root]) {
      const agent = b.agent;
      const as = (method: "get" | "post" | "delete", path: string, body?: object) =>
        agent[method](`${root}/runs/${id}${path}`).set("x-csrf-token", b.csrf).send(body);
      for (const request of [
        as("get", ""), as("get", "/eligible"), as("delete", ""), as("delete", "/calculation"), as("post", "/calculate"),
        as("post", "/approve"), as("post", "/reopen"), as("post", "/employees", { employeeIds: [sara.id] }),
        as("delete", `/payslips/${slip.id}`), as("post", "/components/bulk", { action: "delete", componentId: ids.bonus, employeeIds: [sara.id] }),
        as("post", "/components/import", csv("Employee Code,X\n1,2")), as("get", `/components/template?componentIds=${ids.bonus}`),
      ]) {
        const res = await request;
        expect([400, 404]).toContain(res.status);
      }
    }
    expect((await run(id)).status).toBe("APPROVED");
    expect((await b.get(`/employees/components/holders?componentId=${ids.basic}`).expect(200)).body.data).toEqual([]);
    await a.agent.get(`${a.root}/runs/${id}`).expect(200);
  });
});
