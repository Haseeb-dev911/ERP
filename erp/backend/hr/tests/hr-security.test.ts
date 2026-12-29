import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { app, prisma, signUp } from "../../payroll/tests/helpers";
import { addEmployee, cleanUp, employment, hrClient, newUser, setup, signUpHr, start, type Hr, type Setup } from "./helpers";

let a: Hr;
let b: Hr;
let sa: Setup;
let sb: Setup;
let employeeA: string;
let employeeB: string;
const pdf = { name: "cv.pdf", data: Buffer.from("%PDF-1.4 test").toString("base64") };

beforeAll(async () => {
  await start();
  a = await signUpHr();
  b = await signUpHr();
  sa = await setup(a);
  sb = await setup(b);
  employeeA = await addEmployee(a, sa, "Alpha");
  employeeB = await addEmployee(b, sb, "Beta");
});
afterAll(cleanUp);

describe("authentication and CSRF", () => {
  it("needs a session", async () => {
    await request(app).get(`${a.root}/employees`).expect(401);
    await request(app).get("/api/v1/hr/companies").expect(401);
  });

  it("needs the CSRF token on every write", async () => {
    await a.agent.post(`${a.root}/employees`).send({ firstName: "No", lastName: "Token" }).expect(403);
    await a.agent.delete(`${a.root}/employees/${employeeA}`).expect(403);
  });
});

describe("one company cannot reach another", () => {
  it("answers 404 for another owner's company, whatever the route", async () => {
    for (const path of ["/employees", "/dashboard", "/meta", "/reports/employee", "/logs", "/settings"]) {
      await a.agent.get(b.root + path).expect(404);
    }
    await a.agent.post(`${b.root}/employees`).set("x-csrf-token", a.csrf).send({ firstName: "In", lastName: "Truder" }).expect(404);
  });

  it("does not resolve another company's records by id", async () => {
    await a.get(`/employees/${employeeB}`).expect(404);
    await a.del(`/employees/${employeeB}`).expect(404);
    await a.get(`/employees/${employeeB}/records/bank`).expect(404);
    await a.get(`/employees/${employeeB}/leave`).expect(404);
    await a.post("/overtime", { employeeId: employeeB, fromDate: "2026-02-02", toDate: "2026-02-02", requestedHours: 1, requestedMinutes: 0 }).expect(404);
    await a.post("/attendance/clock-in", { employeeIds: [employeeB] }).expect(404);
    await a.post("/kudos", { employeeId: employeeB, type: "Team Player" }).expect(404);
    await a.get(`/calendar?year=2026&employeeId=${employeeB}`).expect(404);
    expect((await b.get("/overtime")).body.data).toEqual([]);
  });

  it("does not accept another company's ids as choices", async () => {
    await a.put(`/employees/${employeeA}/employment`, employment(sa, { departmentId: sb.departmentId })).expect(400);
    await a.put(`/employees/${employeeA}/employment`, employment(sa, { teamId: sb.teamId })).expect(400);
    await a.put(`/employees/${employeeA}/employment`, employment(sa, { leaveApproverIds: [employeeB] })).expect(400);
    await a.put(`/employees/${employeeA}/policy`, { workPolicyId: sb.workPolicyId }).expect(400);
  });

  it("does not hand over another company's file", async () => {
    const record = (await b.post(`/employees/${employeeB}/records/equipment`, {
      name: "Laptop", assignedDate: "2026-01-05", equipmentType: (await b.get("/options")).body.data.lists.equipment_type[0].name,
    }).expect(201)).body.data.id;
    const file = (await b.post("/files", { ownerType: "record", ownerId: record, ...pdf }).expect(201)).body.data.id;
    await a.get(`/files/${file}`).expect(404);
    await a.del(`/files/${file}`).expect(404);
    await a.get(`/files?ownerType=record&ownerId=${record}`).expect(404);
    await a.post("/files", { ownerType: "record", ownerId: record, ...pdf }).expect(404);
    await b.get(`/files/${file}`).expect(200);
  });

  it("keeps HR and payroll companies of other modules apart", async () => {
    const payroll = await signUp();
    await payroll.agent.get(`/api/v1/hr/companies/${payroll.companyId}/employees`).expect(404);
    await a.agent.get(`/api/v1/payroll/companies/${b.companyId}/employees`).expect(404);
    await a.get(`/employees/${randomUUID()}`).expect(404);
    await a.get("/employees/not-an-id").expect(404);
  });
});

describe("roles", () => {
  it("lets a member do only what the role allows", async () => {
    const user = await newUser();
    const role = (await a.post("/roles", { name: "Viewer", permissions: ["employees.view", "leaves.view"] }).expect(201)).body;
    expect(role.success).toBe(true);
    const roleId = (await a.get("/roles")).body.data.find((r: { name: string }) => r.name === "Viewer").id;
    const userId = (await prisma.user.findUniqueOrThrow({ where: { email: user.email } })).id;
    // Invitations are the next phase, so the membership is written directly.
    await prisma.hrMember.create({ data: { companyId: a.companyId, userId, roleId } });
    const member = hrClient(user.agent, user.csrf, a.companyId);

    await member.get("/employees").expect(200);
    await member.get("/leaves").expect(200);
    for (const path of [
      `/employees/${employeeA}`, `/employees/${employeeA}/records/bank`, `/employees/${employeeA}/records/medical`, "/attendance/board",
      "/expenses", "/reports", "/reports/employee", "/settings", "/roles", "/users", "/logs", "/documents",
    ]) await member.get(path).expect(403);
    await member.post("/employees", { firstName: "Not", lastName: "Allowed" }).expect(403);
    await member.del(`/employees/${employeeA}`).expect(403);
    await member.post("/roles", { name: "Mine", permissions: ["roles.manage"] }).expect(403);
    await member.post("/leaves", { employeeId: employeeA, category: "ANNUAL", fromDate: "2026-02-02", toDate: "2026-02-02" }).expect(403);
    const dashboard = (await member.get("/dashboard").expect(200)).body.data;
    expect(dashboard.pending.expenses).toBeNull();
    expect(dashboard.attendance).toBeNull();
    // HR membership opens nothing in payroll, and nothing in another company.
    await user.agent.get(`/api/v1/payroll/companies/${a.companyId}/employees`).expect(404);
    await user.agent.get(`${b.root}/employees`).expect(404);
    await a.del(`/roles/${roleId}`).expect(409);
  });

  it("refuses unknown permissions", async () => {
    await a.post("/roles", { name: "Odd", permissions: ["everything"] }).expect(400);
  });
});

describe("hostile input", () => {
  it("rejects files that are not what they say", async () => {
    const id = (await a.post("/documents", { title: "Files", type: "Policy" }).expect(201)).body.data.id;
    const upload = (name: string, content: string) => a.post("/files", { ownerType: "document", ownerId: id, name, data: Buffer.from(content).toString("base64") });
    await upload("page.html", "<script>alert(1)</script>").expect(400);
    await upload("image.svg", "<svg/>").expect(400);
    await upload("tool.exe", "MZ").expect(400);
    await upload("fake.pdf", "<script>alert(1)</script>").expect(400);
    await upload("big.txt", "x".repeat(2 * 1024 * 1024 + 1)).expect(400);
    const kept = (await upload("..\\..\\etc\\pass wd.txt", "hello").expect(201)).body.data;
    expect(kept.name).not.toMatch(/[\\/]/);
    for (let i = 0; i < 4; i++) await upload(`n${i}.txt`, "x").expect(201);
    await upload("sixth.txt", "x").expect(409);
  });

  it("rejects extra fields and treats search text as data", async () => {
    await a.post("/leaves", { employeeId: employeeA, category: "ANNUAL", fromDate: "2026-02-02", toDate: "2026-02-02", status: "APPROVED" }).expect(400);
    await a.post("/toil", { employeeId: employeeA, fromDate: "2026-02-02", toDate: "2026-02-02", allowance: "1", status: "APPROVED" }).expect(400);
    await a.put(`/employees/${employeeA}/personal`, { firstName: "A", lastName: "B", userId: randomUUID() }).expect(400);
    await a.get(`/logs?search=${encodeURIComponent("'; DROP TABLE hr_leaves; --")}`).expect(200);
    await a.get("/leaves").expect(200);
  });

  it("keeps formula-like text as text in exports", async () => {
    await a.put(`/employees/${employeeA}/personal`, { firstName: "=HYPERLINK(1)", lastName: "Khan" }).expect(200);
    const res = await a.get("/reports/employee/export?format=xlsx").buffer(true).parse((r, done) => {
      const chunks: Buffer[] = [];
      r.on("data", (c: Buffer) => chunks.push(c));
      r.on("end", () => done(null, Buffer.concat(chunks)));
    }).expect(200);
    const { default: ExcelJS } = await import("exceljs");
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(res.body as never);
    let formulas = 0;
    let found = false;
    book.worksheets[0]!.eachRow((row) => row.eachCell((cell) => {
      if (cell.formula) formulas++;
      if (cell.value === "=HYPERLINK(1)") found = true;
    }));
    expect({ formulas, found }).toEqual({ formulas: 0, found: true });
  });
});
