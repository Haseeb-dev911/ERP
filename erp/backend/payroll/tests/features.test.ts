import ExcelJS from "exceljs";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { app, cleanUp, client, login, mailedToken, newEmail, PASSWORD, signUp, start } from "./helpers";

let a: Awaited<ReturnType<typeof signUp>>;
let ids: { department: string; designation: string; net: string; basic: string; bank: string; loanAccount: string };
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

const binary = (res: request.Test) => res.buffer(true).parse((r, done) => {
  const chunks: Buffer[] = [];
  r.on("data", (c: Buffer) => chunks.push(c));
  r.on("end", () => done(null, Buffer.concat(chunks)));
});

async function sheet(headers: string[], rows: string[][]) {
  const book = new ExcelJS.Workbook();
  const s = book.addWorksheet("x");
  [headers, ...rows].forEach((r) => s.addRow(r));
  return { fileName: "file.xlsx", data: Buffer.from(await book.xlsx.writeBuffer()).toString("base64") };
}

beforeAll(async () => {
  await start();
  a = await signUp();
  const find = async (path: string, key: string, value: string) => (await a.get(path)).body.data.find((x: Record<string, string>) => x[key] === value).id;
  ids = {
    department: (await a.get("/departments")).body.data[0].id,
    designation: (await a.get("/designations")).body.data[0].id,
    net: await find("/accounts", "number", "1008"),
    bank: await find("/accounts", "number", "1012"),
    loanAccount: await find("/accounts", "number", "1009"),
    basic: await find("/components", "code", "E001"),
  };
});
afterAll(cleanUp);

const employee = (firstName: string, over: object = {}) => ({
  firstName, gender: "Male", dateOfBirth: "1990-01-01", departmentId: ids.department, designationId: ids.designation,
  netSalaryAccountId: ids.net, joiningDate: "2026-07-01", payrollStartDate: "2026-07-01", status: "ACTIVE",
  incomeTax: true, eobi: true, socialSecurity: true, province: "PUNJAB", providentFund: false, taxMonthlyOnly: false,
  components: [{ componentId: ids.basic, unit: "1", rate: "100000" }], ...over,
});

describe("accounts and passwords", () => {
  it("blocks login until the email is verified, and tokens work once", async () => {
    const email = newEmail();
    await request(app).post("/api/v1/auth/register").send({ name: "New Person", email, password: PASSWORD }).expect(201);
    const blocked = await request(app).post("/api/v1/auth/login").send({ email, password: PASSWORD }).expect(403);
    expect(blocked.body.code).toBe("EMAIL_NOT_VERIFIED");
    const token = mailedToken(email);
    await request(app).post("/api/v1/auth/verify-email").send({ token }).expect(200);
    await request(app).post("/api/v1/auth/verify-email").send({ token }).expect(400);
    await login(email);
  });

  it("resets a password and ends old sessions without revealing accounts", async () => {
    const b = await signUp();
    const unknown = await request(app).post("/api/v1/auth/forgot-password").send({ email: "nobody@example.com" }).expect(200);
    const known = await request(app).post("/api/v1/auth/forgot-password").send({ email: b.email }).expect(200);
    expect(known.body).toEqual(unknown.body);
    await request(app).post("/api/v1/auth/reset-password").send({ token: mailedToken(b.email), password: "another-long-password" }).expect(200);
    await b.get("/employees").expect(401);
    await request(app).post("/api/v1/auth/login").send({ email: b.email, password: PASSWORD }).expect(401);
    await login(b.email, "another-long-password");
  });
});

describe("users and roles", () => {
  it("invites a user who can do only what the role allows", async () => {
    await a.post("/roles", { name: "Viewer", permissions: ["payroll.employees.access", "payroll.users.access", "payroll.users.add"] }).expect(201);
    const role = (await a.get("/roles")).body.data[0];
    const email = newEmail();
    await a.post("/users", { name: "Staff", email, userType: "USER", roleId: role.id }).expect(201);
    await request(app).post("/api/v1/auth/accept-invite").send({ token: mailedToken(email), password: PASSWORD }).expect(200);
    const session = await login(email);
    const staff = client(session.agent, session.csrf, a.companyId);
    await staff.get("/employees").expect(200);
    await staff.get("/loans").expect(403);
    await staff.get("/departments").expect(200);
    const dashboard = (await staff.get("/dashboard").expect(200)).body.data;
    expect(dashboard.loans).toBeNull();
    await staff.post("/departments", { name: "Nope" }).expect(403);
    // Cannot create an administrator.
    await staff.post("/users", { name: "Boss", email: newEmail(), userType: "ADMIN" }).expect(403);

    const rows = (await a.get("/users")).body.data;
    const owner = rows.find((u: { owner: boolean }) => u.owner);
    await a.del(`/users/${owner.id}`).expect(400);
    const member = rows.find((u: { email: string }) => u.email === email);
    await a.patch(`/users/${member.id}`, { allowedIps: "10.1.2.3" }).expect(200);
    expect((await staff.get("/employees").expect(403)).body.code).toBe("IP_RESTRICTED");
    await a.del(`/users/${member.id}`).expect(200);
    await staff.get("/employees").expect(404);
  });
});

describe("imports, bulk changes and exports", () => {
  const headers = ["First Name", "Gender", "Date of Birth", "Department", "Designation", "Joining Date", "Base Salary"];

  it("imports all employees or none", async () => {
    const good = ["Imran", "male", "05/03/1991", "DP001", "Manager", "01/07/2026", "90000"];
    const bad = ["", "male", "05/03/1991", "DP999", "Manager", "01/07/2026", "90000"];
    const failed = await a.post("/employees/import", await sheet(headers, [good, bad])).expect(400);
    expect(failed.body.message).toContain("Row 3");
    expect((await a.get("/employees")).body.data).toHaveLength(0);
    expect((await a.post("/employees/import", await sheet(headers, [good])).expect(200)).body.data.imported).toBe(1);
    await a.post("/employees", employee("Bilal")).expect(201);
  });

  it("adds, updates and removes a component in bulk", async () => {
    await a.post("/components", { kind: "EARNING", name: "House Rent", accountId: ids.net, incomeTax: true }).expect(201);
    const rent = (await a.get("/components")).body.data.find((c: { name: string }) => c.name === "House Rent");
    const employeeIds = (await a.get("/employees")).body.data.map((e: { id: string }) => e.id);
    const bulk = (action: string, rate = "5000") => a.post("/employees/components/bulk", { action, componentId: rent.id, employeeIds, unit: "1", rate });
    expect((await bulk("add").expect(200)).body.data.changed).toBe(2);
    expect((await bulk("update", "6000").expect(200)).body.data.changed).toBe(2);
    expect((await bulk("delete").expect(200)).body.data.changed).toBe(2);
    const file = await sheet(["Employee Code", `${rent.code} House Rent`], [["EMP0001", "7500"]]);
    expect((await a.post("/employees/components/import", file).expect(200)).body.data.changed).toBe(1);
  });

  it("exports spreadsheets", async () => {
    for (const path of ["/employees/export", "/accounts/export", "/runs/export", "/employees/import/template", "/leaves/import/template"]) {
      const res = await binary(a.get(path)).expect(200);
      expect((res.body as Buffer).subarray(0, 2).toString()).toBe("PK");
    }
  });
});

describe("payroll with the Pakistan defaults, edits and documents", () => {
  let runId = "";

  it("calculates from the seeded rates", async () => {
    await a.post("/leaves/import", { ...(await sheet(["Employee Code", "Unpaid Leave Days", "Late Arrivals"], [["EMP0002", "1", "0"]])), month: "2026-07", recordDate: "2026-07-20" }).expect(200);
    const [leave] = (await a.get("/leaves")).body.data;
    await a.put(`/leaves/${leave.id}`, { unpaidDays: "0", lateAllowed: 0, lateActual: 0 }).expect(200);

    runId = (await a.post("/runs", { month: "2026-07" }).expect(201)).body.data.id;
    const bilal = (await a.get("/employees")).body.data.find((e: { firstName: string }) => e.firstName === "Bilal");
    await a.post(`/runs/${runId}/employees`, { employeeIds: [bilal.id] }).expect(201);
    await a.post(`/runs/${runId}/calculate`).expect(200);
    const [slip] = (await a.get(`/runs/${runId}`)).body.data.payslips;
    const of = (code: string, kind = "DEDUCTION") => slip.lines.find((l: { code: string; kind: string }) => l.code === code && l.kind === kind)?.amount;
    // 100,000 x 12 = 1,200,000 -> 1% of 600,000 = 6,000 a year
    expect(Number(of("S001"))).toBe(500);
    expect(Number(of("S003"))).toBe(407);
    expect(Number(of("S003", "EMPLOYER"))).toBe(2035);
    expect(Number(of("S002", "EMPLOYER"))).toBe(2400);
    expect(of("S002")).toBeUndefined();
  });

  it("marks the payroll stale when a loan or advance changes", async () => {
    const bilal = (await a.get("/employees")).body.data.find((e: { firstName: string }) => e.firstName === "Bilal");
    const loan = { employeeId: bilal.id, accountId: ids.loanAccount, loanDate: "2026-07-01", startDate: "2026-07-01", amount: "10000", alreadyRepaid: "0", monthlyDeduction: "1000" };
    await a.post("/loans", loan).expect(201);
    await a.post(`/runs/${runId}/approve`).expect(409);
    const [saved] = (await a.get("/loans")).body.data;
    await a.put(`/loans/${saved.id}`, { ...loan, monthlyDeduction: "2500" }).expect(200);

    const advance = { employeeId: bilal.id, accountId: ids.loanAccount, bankAccountId: ids.bank, transactionDate: "2026-07-05", payrollDate: "2026-07-31", amount: "3000" };
    const { employeeId, accountId, amount, ...header } = advance;
    await a.post("/advances", { ...header, rows: [{ employeeId, accountId, amount }] }).expect(201);
    const [row] = (await a.get("/advances")).body.data;
    await a.put(`/advances/${row.id}`, { ...advance, amount: "4000" }).expect(200);
    await a.post(`/runs/${runId}/calculate`).expect(200);
    const run = (await a.get(`/runs/${runId}`)).body.data;
    // 100,000 - 500 tax - 407 EOBI - 2,500 loan - 4,000 advance
    expect(run.net).toBe("92593.00");
  });

  it("prints payslips with a template, signature and logo", async () => {
    await a.put("/business", { businessName: "Arzen Traders", ntn: "1234567-8" }).expect(200);
    await a.put("/business/logo", { image: PNG }).expect(200);
    await a.put("/business/logo", { image: "data:image/png;base64,bm90IGFuIGltYWdl" }).expect(400);
    await a.post("/signatures", { name: "Director", image: PNG }).expect(201);
    const [signature] = (await a.get("/signatures")).body.data;
    const defaults = (await a.get("/print-templates/defaults")).body.data;
    defaults.signatures[0] = { show: true, name: "A. Director", label: "Approved by", signatureId: signature.id };
    await a.post("/print-templates", { name: "Main", settings: defaults, isDefault: true }).expect(201);
    const [template] = (await a.get("/print-templates")).body.data;
    await a.post(`/print-templates/${template.id}/copy`).expect(201);
    const isPdf = async (test: request.Test) => expect(((await test.expect(200)).body as Buffer).subarray(0, 4).toString()).toBe("%PDF");
    await isPdf(binary(a.post("/print-templates/preview", defaults)));
    const [slip] = (await a.get(`/runs/${runId}`)).body.data.payslips;
    await isPdf(binary(a.get(`/runs/${runId}/payslips/${slip.id}/pdf`)));
    await a.get(`/runs/${runId}/pdf`).expect(409);
    await a.post(`/runs/${runId}/approve`).expect(200);
    await isPdf(binary(a.get(`/runs/${runId}/pdf`)));
    await binary(a.get(`/runs/${runId}/export`)).expect(200);
  });

  it("keeps the new records inside their company", async () => {
    const b = await signUp();
    const [signature] = (await a.get("/signatures")).body.data;
    const [template] = (await a.get("/print-templates")).body.data;
    const [role] = (await a.get("/roles")).body.data;
    await b.get(`/signatures/${signature.id}/image`).expect(404);
    await b.get(`/print-templates/${template.id}`).expect(404);
    await b.del(`/roles/${role.id}`).expect(404);
    await b.get(`/runs/${runId}/pdf`).expect(404);
    await b.get("/business/logo").expect(404);
  });
});
