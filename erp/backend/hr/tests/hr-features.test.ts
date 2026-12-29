import type request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addDays, today } from "../src/shared/time";
import { addEmployee, assignPolicies, cleanUp, leavePolicy, periodMonday, setup, signUpHr, start, type Hr, type Setup } from "./helpers";

let a: Hr;
let s: Setup;
let one: string;
let two: string;
const ZONE = "Asia/Karachi";

const binary = (res: request.Test) => res.buffer(true).parse((r, done) => {
  const chunks: Buffer[] = [];
  r.on("data", (c: Buffer) => chunks.push(c));
  r.on("end", () => done(null, Buffer.concat(chunks)));
});

beforeAll(async () => {
  await start();
  a = await signUpHr();
  s = await setup(a);
  one = await addEmployee(a, s, "Ayesha");
  two = await addEmployee(a, s, "Omar");
});
afterAll(cleanUp);

describe("expenses and claims", () => {
  let typeId: string;
  let expense: string;
  let claim: string;

  it("totals amount and tax exactly", async () => {
    typeId = (await a.post("/expense-types", { name: "Travel", active: true }).expect(201)).body.data.id;
    expense = (await a.post("/expenses", { employeeId: one, typeId, date: "2026-03-02", amount: "0.10", tax: "0.20" }).expect(201)).body.data.id;
    expect((await a.get("/expenses")).body.data[0]).toMatchObject({ amount: "0.10", tax: "0.20", total: "0.30", status: "PENDING" });
    await a.post("/expenses", { employeeId: one, typeId, date: "2026-03-02", amount: "0" }).expect(400);
    await a.post("/expenses", { employeeId: one, typeId, date: "2026-03-02", amount: "-5" }).expect(400);
  });

  it("claims an expense once, by its own employee, approved by someone else", async () => {
    await a.post("/claims", { employeeId: one, managerId: one, expenseIds: [expense] }).expect(400);
    await a.post("/claims", { employeeId: two, managerId: one, expenseIds: [expense] }).expect(409);
    const results = await Promise.all([1, 2].map(() => a.post("/claims", { employeeId: one, managerId: two, expenseIds: [expense] })));
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    claim = results.find((r) => r.status === 201)!.body.data.id;
    expect((await a.get("/claims")).body.data).toHaveLength(1);
    await a.put(`/expenses/${expense}`, { employeeId: one, typeId, date: "2026-03-02", amount: "9" }).expect(409);
    await a.del(`/expenses/${expense}`).expect(409);
  });

  it("moves through approve and paid, and cannot be claimed again", async () => {
    await a.post(`/claims/${claim}/pay`).expect(409);
    await a.post(`/claims/${claim}/approve`).expect(200);
    await a.post(`/claims/${claim}/approve`).expect(409);
    await a.post(`/claims/${claim}/pay`).expect(200);
    await a.post(`/claims/${claim}/return`, { to: "EXPENSES" }).expect(409);
    await a.post(`/claims/${claim}/return`, { to: "APPROVED" }).expect(200);
    await a.post(`/claims/${claim}/return`, { to: "EXPENSES" }).expect(200);
    expect((await a.get("/claims")).body.data).toEqual([]);
    expect((await a.get("/expenses")).body.data[0].status).toBe("PENDING");
  });
});

describe("dashboard", () => {
  it("counts real records", async () => {
    const annual = (await a.post("/leave-policies", leavePolicy()).expect(201)).body.data.id;
    await assignPolicies(a, one, { workPolicyId: s.workPolicyId, annualPolicyId: annual });
    const monday = await periodMonday(a, 2);
    await a.post("/leaves", { employeeId: one, category: "ANNUAL", fromDate: monday, toDate: monday }).expect(201);
    await a.post("/toil", { employeeId: two, fromDate: monday, toDate: monday, allowance: "1" }).expect(201);
    await a.post("/attendance/clock-in", { employeeIds: [two] }).expect(201);
    const data = (await a.get("/dashboard").expect(200)).body.data;
    expect(data.date).toBe(today(ZONE));
    expect(data.overview.total).toBe(2);
    expect(data.pending).toEqual({ leaves: 1, toil: 1, overtime: 0, expenses: 0 });
    expect(data.attendance.clockIn).toHaveLength(1);
    expect(data.attendance.clockOut).toHaveLength(0);
    expect(data.leave.today.length + data.leave.week.length).toBeLessThanOrEqual(1);
  });

  it("saves each user's own layouts with one default", async () => {
    await a.post("/layouts", { name: "Mine", widgets: ["quickActions"], isDefault: true }).expect(201);
    await a.post("/layouts", { name: "Other", widgets: ["leaveStatus", "leaveStatus"], isDefault: true }).expect(201);
    const layouts = (await a.get("/layouts")).body.data;
    expect(layouts.filter((l: { isDefault: boolean }) => l.isDefault).map((l: { name: string }) => l.name)).toEqual(["Other"]);
    expect(layouts.find((l: { name: string }) => l.name === "Other").widgets).toEqual(["leaveStatus"]);
    await a.post("/layouts", { name: "Mine", widgets: ["quickActions"] }).expect(409);
    await a.post("/layouts", { name: "Empty", widgets: [] }).expect(400);
    await a.post("/layouts", { name: "Bad", widgets: ["salaries"] }).expect(400);
    await a.del(`/layouts/${layouts[0].id}`).expect(200);
  });
});

describe("reports", () => {
  it("runs all eleven reports and exports each", async () => {
    const catalogue = (await a.get("/reports").expect(200)).body.data;
    expect(catalogue).toHaveLength(11);
    for (const report of catalogue) {
      const run = (await a.get(`/reports/${report.key}?range=thisMonth&groupBy=${report.groupBy[0]}&departmentId=`).expect(200)).body.data;
      expect(run.columns[0].label).toBe("S.No.");
      const pdf = await binary(a.get(`/reports/${report.key}/export?format=pdf`)).expect(200);
      expect((pdf.body as Buffer).subarray(0, 4).toString()).toBe("%PDF");
      const xlsx = await binary(a.get(`/reports/${report.key}/export?format=xlsx&groupBy=${report.groupBy[0]}`)).expect(200);
      expect((xlsx.body as Buffer).subarray(0, 2).toString()).toBe("PK");
    }
    await a.get("/reports/nothing").expect(404);
    await a.get("/reports/employee/export?format=html").expect(400);
  });

  it("totals a column without floating point error and remembers settings", async () => {
    const typeId = (await a.get("/options")).body.data.expenseTypes[0].id;
    const ids = [];
    for (const amount of ["0.10", "0.20"]) {
      ids.push((await a.post("/expenses", { employeeId: two, typeId, date: today(ZONE), amount }).expect(201)).body.data.id);
    }
    await a.post("/claims", { employeeId: two, managerId: one, expenseIds: ids }).expect(201);
    const run = (await a.get("/reports/expense-claim?range=today").expect(200)).body.data;
    expect(run.rows).toHaveLength(2);
    expect(run.totals).toMatchObject({ amount: "0.3", tax: "0", total: "0.3" });
    await a.put("/reports/expense-claim/settings", { title: "Claims", hidden: ["tax"], landscape: false }).expect(200);
    const changed = (await a.get("/reports/expense-claim?range=today")).body.data;
    expect(changed.title).toBe("Claims");
    expect(changed.columns.map((c: { key: string }) => c.key)).not.toContain("tax");
    await a.del("/reports/expense-claim/settings").expect(200);
    expect((await a.get("/reports/expense-claim?range=today")).body.data.title).toBe("Expense Claim Report");
  });
});

describe("documents, kudos and calendar", () => {
  const file = { name: "policy.pdf", data: Buffer.from("%PDF-1.4 test").toString("base64") };

  it("keeps a document's files and read status", async () => {
    const type = "Policy";
    const id = (await a.post("/documents", { title: "Handbook", type, mandatory: true }).expect(201)).body.data.id;
    await a.post("/documents", { title: "Bad", type, issuedOn: "2026-05-02", expiresOn: "2026-05-01" }).expect(400);
    await a.post("/files", { ownerType: "document", ownerId: id, ...file }).expect(201);
    let row = (await a.get("/documents")).body.data[0];
    expect(row).toMatchObject({ title: "Handbook", read: false });
    await a.post(`/documents/${id}/read`).expect(200);
    await a.post(`/documents/${id}/read`).expect(200);
    row = (await a.get("/documents")).body.data[0];
    expect(row.read).toBe(true);
    expect(row.readers).toHaveLength(1);
    const download = await binary(a.get(`/files/${row.files[0].id}`)).expect(200);
    expect(download.headers["content-disposition"]).toContain("attachment");
    expect(download.headers["content-type"]).toContain("application/pdf");
    await a.del(`/documents/${id}`).expect(200);
    await a.get(`/files/${row.files[0].id}`).expect(404);
  });

  it("gives kudos from the company's list and ranks by count", async () => {
    const type = (await a.get("/options")).body.data.lists.kudos_type[0].name;
    await a.post("/kudos", { employeeId: one, type: "Invented" }).expect(400);
    await a.post("/kudos", { employeeId: one, type, badge: "Gold Medal" }).expect(201);
    await a.post("/kudos", { employeeId: one, type }).expect(201);
    await a.post("/kudos", { employeeId: two, type }).expect(201);
    const board = (await a.get("/kudos/leaderboard?period=year").expect(200)).body.data;
    expect(board[0]).toMatchObject({ id: one, total: 2, badges: { "Gold Medal": 1 } });
  });

  it("shows a year and a team week", async () => {
    const monday = await periodMonday(a, 2);
    const year = (await a.get(`/calendar?year=${monday.slice(0, 4)}&employeeId=${one}`).expect(200)).body.data;
    expect(year.leaves).toHaveLength(1);
    const week = (await a.get(`/calendar/team?start=${addDays(monday, 3)}`).expect(200)).body.data;
    expect(week.start).toBe(monday);
    expect(week.leaves).toHaveLength(1);
  });
});

describe("settings", () => {
  it("manages policies, locations and lists, and protects what is in use", async () => {
    const days = Array.from({ length: 7 }, () => ({ working: true, start: "08:00", end: "16:00", breakMinutes: 30 }));
    await a.post("/work-policies", { name: "All week", type: "FIXED", days }).expect(201);
    await a.post("/work-policies", { name: "Six", type: "FIXED", days: days.slice(1) }).expect(400);
    await a.del(`/work-policies/${s.workPolicyId}`).expect(409);
    await a.post("/locations", { name: "HQ", radius: "50", latitude: "31.52", longitude: "74.35" }).expect(201);
    await a.post("/locations", { name: "Nowhere", radius: "50", latitude: "95", longitude: "74" }).expect(400);
    await a.del(`/lists/team/${s.teamId}`).expect(409);
    await a.post("/lists/currency", { name: "XYZ" }).expect(409);
    // Log dates and entry dates are the company's days.
    const now = today(ZONE);
    expect((await a.get(`/logs?from=${now}&to=${now}`).expect(200)).body.data.rows.length).toBeGreaterThan(0);
    expect((await a.get(`/logs?from=${addDays(now, 1)}`).expect(200)).body.data.rows).toHaveLength(0);
    await a.post("/toil", { employeeId: one, fromDate: "2026-03-02", toDate: "2026-03-02", allowance: "1" }).expect(201);
    expect((await a.get("/toil").expect(200)).body.data[0].entryDate).toBe(now);
    expect((await a.get("/users").expect(200)).body.data).toHaveLength(1);
  });
});
