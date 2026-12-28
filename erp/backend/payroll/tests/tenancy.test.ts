import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { app, cleanUp, client, login, mailedToken, newEmail, PASSWORD, prisma, start } from "./helpers";

beforeAll(start);
afterAll(cleanUp);

type Session = Awaited<ReturnType<typeof login>>;
const signup = (email: string) => request(app).post("/api/v1/auth/signup").send({ name: "Tenant", email, password: PASSWORD });

async function register() {
  const email = newEmail();
  await signup(email).expect(201);
  await request(app).post("/api/v1/auth/verify-email").send({ token: mailedToken(email) }).expect(200);
  return { email, ...(await login(email)) };
}

async function addCompany(user: Session, name: string) {
  const res = await user.agent.post("/api/v1/companies").set("x-csrf-token", user.csrf).send({ name }).expect(201);
  return client(user.agent, user.csrf, res.body.data.id as string);
}
type Company = Awaited<ReturnType<typeof addCompany>>;

const list = async (company: Company, path: string) => (await company.get(path).expect(200)).body.data;

/** The ids an employee, loan or advance needs, taken from one company. */
async function masters(company: Company) {
  const accounts = await list(company, "/accounts");
  const account = (number: string) => accounts.find((a: { number: string }) => a.number === number).id as string;
  return {
    departmentId: (await list(company, "/departments"))[0].id as string,
    designationId: (await list(company, "/designations"))[0].id as string,
    basicId: (await list(company, "/components")).find((c: { code: string }) => c.code === "E001").id as string,
    net: account("1008"), loan: account("1009"), advance: account("1010"), bank: account("1012"),
  };
}

const employee = (m: Awaited<ReturnType<typeof masters>>, firstName: string) => ({
  firstName, gender: "Male", dateOfBirth: "1990-01-01", departmentId: m.departmentId, designationId: m.designationId,
  netSalaryAccountId: m.net, joiningDate: "2026-07-01", payrollStartDate: "2026-07-01", status: "ACTIVE",
  incomeTax: true, eobi: false, socialSecurity: false, providentFund: false, taxMonthlyOnly: false,
  components: [{ componentId: m.basicId, unit: "1", rate: "50000" }],
});

/** Every list that holds business records; a new company must have none. */
const RECORDS = ["/employees", "/loans", "/advances", "/leaves", "/runs", "/signatures", "/print-templates"];

describe("multi-tenancy", () => {
  let userA: Awaited<ReturnType<typeof register>>;
  let userB: Awaited<ReturnType<typeof register>>;
  let a1: Company;
  let a2: Company;
  let b1: Company;
  let ids: Awaited<ReturnType<typeof masters>>;
  let employeeId = "";
  let runId = "";

  beforeAll(async () => {
    userA = await register();
    userB = await register();
    a1 = await addCompany(userA, "First Traders");
    a2 = await addCompany(userA, "Second Traders");
    b1 = await addCompany(userB, "First Traders"); // another user may use the same name
    ids = await masters(a1);
    employeeId = (await a1.post("/employees", employee(ids, "Ayesha")).expect(201)).body.data.id;
    runId = (await a1.post("/runs", { month: "2026-07" }).expect(201)).body.data.id;
    await a1.post(`/runs/${runId}/employees`, { employeeIds: [employeeId] }).expect(201);
  });

  it("lists only the signed-in user's companies", async () => {
    const names = async (u: Session) => (await u.agent.get("/api/v1/companies").expect(200)).body.data.map((c: { id: string }) => c.id);
    expect(await names(userA)).toEqual([a1.companyId, a2.companyId]);
    expect(await names(userB)).toEqual([b1.companyId]);
  });

  it("starts every company with no business records", async () => {
    for (const company of [a2, b1]) {
      for (const path of RECORDS) expect(await list(company, path), path).toEqual([]);
    }
  });

  it("returns the selected company's data when switching", async () => {
    expect((await list(a1, "/employees")).map((e: { firstName: string }) => e.firstName)).toEqual(["Ayesha"]);
    expect(await list(a2, "/employees")).toEqual([]);
    // The same user cannot reach a record of one company through another.
    await a2.get(`/employees/${employeeId}`).expect(404);
    await a2.get(`/runs/${runId}`).expect(404);
  });

  it("refuses another user's company on every payroll route", async () => {
    const id = randomUUID();
    const reads = [
      "/dashboard", "/logs", "/business", "/business/logo", "/departments", "/designations", "/accounts", "/components",
      "/employees", `/employees/${employeeId}`, "/rates/statutory", "/rates/tax-slabs?taxYear=2026", "/rates/social-security",
      "/loans", "/advances", "/leaves", "/runs", `/runs/${runId}`, `/runs/${runId}/journal`, `/runs/${runId}/eligible`,
      "/signatures", "/print-templates", `/runs/${runId}/pdf`,
    ];
    const attacker = client(userB.agent, userB.csrf, a1.companyId);
    for (const path of reads) {
      // The owner reaches a real route here, so the 404 below is the company check and not a mistyped path.
      expect((await a1.get(path)).body.message, path).not.toBe("Route not found.");
      const res = await attacker.get(path);
      expect(res.status, path).toBe(404);
    }
    // Built lazily and sent one at a time.
    const writes = [
      attacker.post("/employees", employee(ids, "Intruder")), attacker.put(`/employees/${employeeId}`, employee(ids, "Changed")),
      attacker.del(`/employees/${employeeId}`), attacker.post("/departments", { name: "Intruders" }),
      attacker.post("/runs", { month: "2026-08" }), attacker.post(`/runs/${runId}/calculate`), attacker.del(`/runs/${runId}`),
      attacker.put("/business", { businessName: "Taken over" }), attacker.post("/signatures", { name: "x", image: "x" }),
    ];
    for (const [i, write] of writes.entries()) expect((await write).status, `write ${i}`).toBe(404);
    expect((await list(a1, "/employees"))[0].firstName).toBe("Ayesha");
  });

  it("refuses another company's record ids inside the user's own company", async () => {
    const own = await masters(b1);
    await b1.get(`/employees/${employeeId}`).expect(404);
    await b1.get(`/runs/${runId}`).expect(404);
    await b1.del(`/employees/${employeeId}`).expect(404);
    const ownEmployee = (await b1.post("/employees", employee(own, "Bilal")).expect(201)).body.data.id;
    const loan = { employeeId: ownEmployee, accountId: own.loan, loanDate: "2026-07-01", startDate: "2026-07-01", amount: "100", monthlyDeduction: "10" };
    const advance = (accountId: string, bankAccountId: string) =>
      ({ transactionDate: "2026-07-01", payrollDate: "2026-07-31", bankAccountId, rows: [{ employeeId: ownEmployee, accountId, amount: "10" }] });

    await b1.post("/loans", { ...loan, accountId: ids.loan }).expect(400);
    await b1.post("/advances", advance(ids.advance, own.bank)).expect(400);
    await b1.post("/advances", advance(own.advance, ids.bank)).expect(400);
    await b1.post("/employees", employee(ids, "Borrowed")).expect((res) => expect(res.status).toBeGreaterThanOrEqual(400));

    const loanId = (await b1.post("/loans", loan).expect(201)).body.data.id;
    await b1.put(`/loans/${loanId}`, { ...loan, accountId: ids.loan }).expect(400);
    await b1.post(`/loans/${loanId}/repayments`, { date: "2026-07-02", amount: "5", bankAccountId: ids.bank }).expect(400);
    await b1.post("/advances", advance(own.advance, own.bank)).expect(201);
  });

  it("has row-level security on every table that carries a companyId", async () => {
    const open = await prisma.$queryRaw<{ table: string }[]>`
      SELECT c.relname AS "table" FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
      JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'companyId' AND NOT a.attisdropped
      WHERE c.relkind = 'r' AND NOT c.relrowsecurity`;
    expect(open).toEqual([]);
  });
});

describe("accounts", () => {
  it("accepts any email provider", async () => {
    for (const domain of ["gmail.com", "yahoo.com", "outlook.com", "company.com.pk"]) {
      const email = newEmail().replace("example.com", domain);
      await signup(email).expect(201);
      await prisma.user.delete({ where: { email } });
    }
  });

  it("treats capitals and surrounding spaces as the same address", async () => {
    const owner = await register();
    const variant = `  ${owner.email.toUpperCase()}  `;
    expect((await signup(variant).expect(409)).body.code).toBe("EMAIL_EXISTS");
    await login(variant);
  });

  it("stores the normalised form and rejects bad addresses", async () => {
    const email = newEmail();
    await signup(`  ${email.toUpperCase()} `).expect(201);
    expect(await prisma.user.findUnique({ where: { email } })).toBeTruthy();
    await signup("not-an-email").expect(400);
  });

  it("creates one account when two signups race", async () => {
    const email = newEmail();
    const results = await Promise.all([signup(email), signup(email.toUpperCase())]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(results.find((r) => r.status === 409)!.body.code).toBe("EMAIL_EXISTS");
  });

  it("is protected by the database itself", async () => {
    const data = { name: "Direct", passwordHash: "x" };
    await expect(prisma.user.create({ data: { ...data, email: `UPPER-${randomUUID()}@example.com` } })).rejects.toThrow();
    await expect(prisma.user.create({ data: { ...data, email: ` ${randomUUID()}@example.com` } })).rejects.toThrow();
  });
});
