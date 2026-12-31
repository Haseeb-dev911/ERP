import { randomUUID } from "node:crypto";
import { deflateRawSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { outbox, prisma } from "../../payroll/tests/helpers";
import { MAX_COMPANY_BYTES } from "../src/shared/files";
import { addEmployee, assignPolicies, cleanUp, employment, giveAccess, hrClient, leavePolicy, newUser, periodMonday, setup, signUpHr, start, type Hr, type Setup } from "./helpers";

// One test for each finding of the security review.
let a: Hr;
let s: Setup;
let employee: string;
let approver: string;
let annual: string;

beforeAll(async () => {
  await start();
  a = await signUpHr();
  s = await setup(a);
  employee = await addEmployee(a, s, "Sana");
  approver = await addEmployee(a, s, "Bilal");
  annual = (await a.post("/leave-policies", leavePolicy()).expect(201)).body.data.id;
  await assignPolicies(a, employee, { workPolicyId: s.workPolicyId, annualPolicyId: annual });
});
afterAll(cleanUp);

/** A signed-in member with exactly these permissions, written directly until invitations exist. */
async function member(permissions: string[]) {
  const user = await newUser();
  const name = `Role ${randomUUID().slice(0, 8)}`;
  await a.post("/roles", { name, permissions }).expect(201);
  const role = (await a.get("/roles")).body.data.find((r: { name: string }) => r.name === name);
  const { id: userId } = await prisma.user.findUniqueOrThrow({ where: { email: user.email } });
  await prisma.hrMember.create({ data: { companyId: a.companyId, userId, roleId: role.id } });
  return { ...hrClient(user.agent, user.csrf, a.companyId), roleId: role.id as string };
}

const book = async (week: number, over: object = {}) => {
  const day = await periodMonday(a, week);
  return (await a.post("/leaves", { employeeId: employee, category: "ANNUAL", fromDate: day, toDate: day, ...over }).expect(201)).body.data.id as string;
};

describe("notification emails", () => {
  it("carry no links and name the company", async () => {
    await a.put(`/employees/${employee}/employment`, employment(s, { leaveApproverIds: [approver] })).expect(200);
    // Email goes only to someone who has accepted access.
    const { email } = await giveAccess(a, approver, "MANAGER");
    const note = { enabled: true, subject: "Sign in at http://evil.example/login", text: "Reset at www.evil.example or evil.example/now, {employee_name}." };
    await a.patch("/settings", { notifications: { leaveRequest: note, leaveDecision: note, claimRequest: note, claimDecision: note } }).expect(200);
    await book(1);
    const mail = outbox.filter((m) => m.to === email).at(-1)!;
    expect(`${mail.subject} ${mail.text}`).not.toContain("evil");
    expect(mail.text).toContain("[link removed]");
    expect(mail.text).toContain("Sent automatically by the ERP for Arzen HR.");
  });

  it("stop at the account's daily limit", async () => {
    const { accountKey, takeAllowance } = await import("../src/shared/quota");
    // A small limit: the counting is what matters, and it is kept in the database.
    const account = accountKey(randomUUID());
    for (let i = 0; i < 3; i++) expect(await takeAllowance(account, 3, undefined, "2026-01-01")).toBe(true);
    expect(await takeAllowance(account, 3, undefined, "2026-01-01")).toBe(false);
    expect(await takeAllowance(account, 3, undefined, "2026-01-02")).toBe(true);
    await prisma.rateCounter.deleteMany({ where: { key: account } });
  });
});

/** A zip with one deflated part that claims to be tiny, whatever it holds. */
function zipOf(content: Buffer) {
  const name = Buffer.from("xl/worksheets/sheet1.xml");
  const packed = deflateRawSync(content);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(8, 8);
  local.writeUInt32LE(packed.length, 18);
  local.writeUInt32LE(100, 22);
  local.writeUInt16LE(name.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(8, 10);
  central.writeUInt32LE(packed.length, 20);
  central.writeUInt32LE(100, 24);
  central.writeUInt16LE(name.length, 28);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(central.length + name.length, 12);
  end.writeUInt32LE(local.length + name.length + packed.length, 16);
  return Buffer.concat([local, name, packed, central, name, end]);
}

describe("imports", () => {
  const send = (fileName: string, content: Buffer) => a.post("/employees/import", { fileName, data: content.toString("base64") });

  it("refuse a very wide CSV before parsing it", async () => {
    const header = Array.from({ length: 16_384 }, (_, i) => `c${i}`).join(",");
    const res = await send("wide.csv", Buffer.from(`${header}\n${"1\n".repeat(50)}`)).expect(400);
    expect(res.body.message).toContain("too much data");
  });

  it("refuse a spreadsheet that unpacks far beyond its size", async () => {
    const res = await send("bomb.xlsx", zipOf(Buffer.alloc(12 * 1024 * 1024, " "))).expect(400);
    expect(res.body.message).toContain("too much data");
  });

  it("report over-long values as row errors", async () => {
    const res = await send("long.csv", Buffer.from(`First Name,Last Name,Ref No.\nA,B,${"9".repeat(41)}\n`)).expect(200);
    expect(res.body.data).toMatchObject({ imported: 0, invalid: 1 });
  });
});

describe("what a role can see and do", () => {
  it("hides leave types and reasons from a calendar-only role", async () => {
    await book(2, { notes: "Private reason" });
    const viewer = await member(["calendar.view"]);
    const week = (await viewer.get(`/calendar/team?start=${await periodMonday(a, 2)}`).expect(200)).body.data;
    expect(week.leaves[0]).toMatchObject({ category: "LEAVE", notes: null });
    expect((await a.get(`/calendar/team?start=${await periodMonday(a, 2)}`)).body.data.leaves[0]).toMatchObject({ category: "ANNUAL", notes: "Private reason" });
  });

  it("gives no employee names to a role that never picks an employee", async () => {
    const reader = await member(["documents.view"]);
    expect((await reader.get("/options").expect(200)).body.data.employees).toEqual([]);
    expect((await a.get("/options")).body.data.employees.length).toBeGreaterThan(0);
  });

  it("does not let a role manager grant, change or remove more than they hold", async () => {
    const manager = await member(["roles.manage", "employees.view"]);
    await manager.post("/roles", { name: "Snoop", permissions: ["bank.view"] }).expect(403);
    await manager.put(`/roles/${manager.roleId}`, { name: "Mine", permissions: ["roles.manage", "employees.view", "medical.view"] }).expect(403);
    const all = (await a.get("/roles")).body.data.find((r: { name: string }) => r.name === "HR Administrator");
    await manager.del(`/roles/${all.id}`).expect(403);
    await manager.put(`/roles/${all.id}`, { name: "HR Administrator", permissions: ["employees.view"] }).expect(403);
    await manager.post("/roles", { name: "Lookers", permissions: ["employees.view"] }).expect(201);
  });

  it("lets only an approver set approved overtime, and counts only approved hours", async () => {
    const worker = await member(["time.view", "time.add"]);
    const entry = { employeeId: employee, fromDate: "2026-03-02", toDate: "2026-03-02", requestedHours: 1, requestedMinutes: 0 };
    await worker.post("/overtime", { ...entry, approvedHours: 744 }).expect(403);
    const id = (await worker.post("/overtime", entry).expect(201)).body.data.id;
    const report = async () => (await a.get("/reports/overtime?range=custom&from=2026-03-01&to=2026-03-31").expect(200)).body.data.rows[0];
    expect((await report()).approved).toBe("");
    await a.post(`/overtime/${id}/approve`).expect(200);
    expect((await report()).approved).toBe("1h 00m");
  });

  it("keeps evidence on approved leave unless the role could delete the leave", async () => {
    const id = await book(3);
    const file = (await a.post("/files", { ownerType: "leave", ownerId: id, name: "note.txt", data: Buffer.from("x").toString("base64") }).expect(201)).body.data.id;
    await a.post(`/leaves/${id}/approve`).expect(200);
    const booker = await member(["leaves.view", "leaves.add"]);
    await booker.del(`/files/${file}`).expect(403);
    await a.del(`/files/${file}`).expect(200);
  });
});

describe("limits and protected records", () => {
  it("stops uploads once the company's storage is used", async () => {
    const id = (await a.post("/documents", { title: "Big", type: "Policy" }).expect(201)).body.data.id;
    const filler = await prisma.hrFile.create({
      data: { companyId: a.companyId, ownerType: "document", ownerId: randomUUID(), name: "filler", mime: "text/plain", size: MAX_COMPANY_BYTES, data: new Uint8Array(1) },
    });
    const res = await a.post("/files", { ownerType: "document", ownerId: id, name: "one.txt", data: Buffer.from("x").toString("base64") }).expect(409);
    expect(res.body.message).toContain("storage");
    await prisma.hrFile.delete({ where: { id: filler.id } });
  });

  it("does not let payroll's delete destroy HR history", async () => {
    const res = await a.payroll.del(`/employees/${employee}`).expect(409);
    expect(res.body.message).toContain("in HR");
    expect((await a.get("/leaves")).body.data.length).toBeGreaterThan(0);
    const spare = await addEmployee(a, s, "Spare");
    await a.payroll.del(`/employees/${spare}`).expect(200);
  });

  it("adds only one of two overlapping leave periods sent together", async () => {
    const results = await Promise.all(["2040-01-01", "2040-06-01"].map((startDate) => a.post("/leave-periods", { startDate })));
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
  });

  it("refuses a PDF too large to lay out", async () => {
    const { reportPdf } = await import("../src/modules/reports/reports.export");
    const rows = Array.from({ length: 2001 }, () => ({}));
    await expect(reportPdf({ key: "x", title: "X", columns: [], rows, totals: null, criteriaText: "", landscape: true, printedOn: "2026-01-01" }, { business: "A", lines: [] }))
      .rejects.toThrow("at most 2000 rows");
  });
});
