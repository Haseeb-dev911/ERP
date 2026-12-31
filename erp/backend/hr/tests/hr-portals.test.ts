import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { app, login, mailedToken, newEmail, PASSWORD } from "../../payroll/tests/helpers";
import {
  addEmployee, assignPolicies, cleanUp, hrClient, invitation, lastMonday, leavePolicy, periodMonday, setup, signUpHr, start, visitor, type Hr, type Setup,
} from "./helpers";

type Client = ReturnType<typeof hrClient> & { employeeId: string };

let owner: Hr;
let s: Setup;
let policyId: string;
let manager: Client;
let second: Client;
let report: Client;
let outsider: Client;

/** An employee who has accepted an invitation to the given dashboard, signed in, with leave policies. */
async function member(firstName: string, dashboard: "EMPLOYEE" | "MANAGER", approvers: string[] = []): Promise<Client> {
  const employeeId = await addEmployee(owner, s, firstName, { leaveApproverIds: approvers, expenseApproverIds: approvers });
  await assignPolicies(owner, employeeId, { workPolicyId: s.workPolicyId, annualPolicyId: policyId });
  const email = newEmail();
  await owner.post("/invitations", { email, employeeId, access: [{ dashboard }] }).expect(201);
  await invitation(await visitor(), "accept", { companyId: owner.companyId, token: mailedToken(email), name: firstName, password: PASSWORD }).expect(200);
  const session = await login(email);
  return { ...hrClient(session.agent, session.csrf, owner.companyId), employeeId };
}

const leave = (monday: string, over: object = {}) => ({ category: "ANNUAL", fromDate: monday, toDate: monday, ...over });

beforeAll(async () => {
  await start();
  owner = await signUpHr();
  s = await setup(owner);
  policyId = (await owner.post("/leave-policies", leavePolicy()).expect(201)).body.data.id;
  manager = await member("Mariam", "MANAGER");
  second = await member("Nasir", "MANAGER");
  // Two managers, both named as approvers.
  report = await member("Rida", "EMPLOYEE", [manager.employeeId, second.employeeId]);
  outsider = await member("Usman", "EMPLOYEE");
});
afterAll(cleanUp);

describe("who may use which side", () => {
  it("keeps each dashboard to those given it", async () => {
    await report.get("/me").expect(200);
    await report.get("/team").expect(403);
    await report.get("/employees").expect(403);
    await manager.get("/team").expect(200);
    await manager.get("/me").expect(403);
    await manager.get("/leaves").expect(403);
    const stranger = await signUpHr();
    await stranger.agent.get(`${owner.root}/me`).expect(404);
    await stranger.agent.get(`${owner.root}/team`).expect(404);
    await request(app).get(`${owner.root}/me`).expect(401);
    // The owner works as manager without an employee record, over everyone.
    expect((await owner.get("/team").expect(200)).body.data.length).toBeGreaterThanOrEqual(4);
    await owner.get("/me").expect(409);
  });
});

describe("the employee side", () => {
  it("only ever acts on the person's own record", async () => {
    const profile = (await report.get("/me").expect(200)).body.data;
    expect(profile).toMatchObject({ employeeId: report.employeeId, name: "Rida Khan" });
    expect(profile.leaveApprovers).toHaveLength(2);
    expect(profile).not.toHaveProperty("accountNumber");

    // A different employee id in the body is ignored.
    const monday = await periodMonday(owner, 2);
    await report.post("/me/leaves", leave(monday, { employeeId: outsider.employeeId })).expect(201);
    const mine = (await report.get("/me/leaves").expect(200)).body.data;
    expect(mine.map((l: { employeeId: string }) => l.employeeId)).toEqual([report.employeeId]);
    expect((await outsider.get("/me/leaves").expect(200)).body.data).toEqual([]);
    expect((await report.get("/me/leave").expect(200)).body.data.balances[0]).toMatchObject({ pending: "1.00", available: "13.00" });
    await outsider.post(`/me/leaves/${mine[0].id}/cancel`).expect(404);
  });

  it("may withdraw a pending request but not an approved one", async () => {
    const pending = (await report.post("/me/leaves", leave(await periodMonday(owner, 3))).expect(201)).body.data.id;
    await report.post(`/me/leaves/${pending}/cancel`).expect(200);
    const approved = (await report.post("/me/leaves", leave(await periodMonday(owner, 4))).expect(201)).body.data.id;
    await manager.post(`/team/leaves/${approved}/approve`).expect(200);
    await report.post(`/me/leaves/${approved}/cancel`).expect(409);
  });

  it("is held to the employee leave types and to HR-only policies", async () => {
    const special = (await owner.post("/leave-policies", leavePolicy({ category: "OTHER", name: "Sabbatical", policyCode: "SAB", hrOnly: true })).expect(201)).body.data.id;
    const monday = await periodMonday(owner, 5);
    await report.post("/me/leaves", leave(monday, { category: "OTHER", policyId: special })).expect(403);
    expect((await report.get("/me/options").expect(200)).body.data.leavePolicies.map((p: { name: string }) => p.name)).not.toContain("Sabbatical");

    const all = ["ANNUAL", "CASUAL", "SICK", "OTHER", "TOIL"];
    await owner.patch("/settings", { leaveTypes: { hr: all, manager: all, employee: ["SICK"] } }).expect(200);
    await report.post("/me/leaves", leave(monday)).expect(400);
    await owner.patch("/settings", { leaveTypes: { hr: all, manager: all, employee: all } }).expect(200);
  });

  it("cannot set approved figures or touch another's expense", async () => {
    const day = lastMonday();
    const overtime = { employeeId: outsider.employeeId, fromDate: day, toDate: day, requestedHours: 1, requestedMinutes: 0 };
    await report.post("/me/overtime", { ...overtime, approvedHours: 1, approvedMinutes: 0 }).expect(403);
    await report.post("/me/overtime", overtime).expect(201);
    expect((await report.get("/me/overtime").expect(200)).body.data).toMatchObject([{ employeeId: report.employeeId }]);

    const typeId = (await owner.post("/expense-types", { name: "Travel", active: true }).expect(201)).body.data.id;
    const expense = (await report.post("/me/expenses", { typeId, date: day, amount: "700" }).expect(201)).body.data.id;
    await outsider.put(`/me/expenses/${expense}`, { typeId, date: day, amount: "1" }).expect(404);
    await outsider.del(`/me/expenses/${expense}`).expect(404);
    const file = { ownerType: "expense", ownerId: expense, name: "receipt.pdf", data: Buffer.from("%PDF-1.4 r").toString("base64") };
    const fileId = (await report.post("/me/files", file).expect(201)).body.data.id;
    await report.get(`/me/files/${fileId}`).expect(200);
    await outsider.get(`/me/files/${fileId}`).expect(404);
    await outsider.post("/me/files", file).expect(404);

    await report.post("/me/claims", { managerId: outsider.employeeId, expenseIds: [expense] }).expect(400);
    const claim = (await report.post("/me/claims", { managerId: manager.employeeId, expenseIds: [expense] }).expect(201)).body.data.id;
    await report.post("/me/files", file).expect(409);
    await outsider.get(`/me/claims/${claim}`).expect(404);
    expect((await second.get("/team/claims").expect(200)).body.data).toHaveLength(1);
    await manager.post(`/team/claims/${claim}/approve`).expect(200);
    expect((await report.get("/me/claims").expect(200)).body.data[0]).toMatchObject({ status: "APPROVED" });
  });
});

describe("the manager side", () => {
  it("sees and decides only for the team, which may have several managers", async () => {
    for (const who of [manager, second]) {
      expect((await who.get("/team").expect(200)).body.data.map((e: { id: string }) => e.id)).toEqual([report.employeeId]);
      expect((await who.get("/team/leaves").expect(200)).body.data.every((l: { employeeId: string }) => l.employeeId === report.employeeId)).toBe(true);
    }
    const monday = await periodMonday(owner, 6);
    const other = (await outsider.post("/me/leaves", leave(monday)).expect(201)).body.data.id;
    await manager.post(`/team/leaves/${other}/approve`).expect(404);
    await manager.post("/team/leaves", leave(monday, { employeeId: outsider.employeeId })).expect(404);
    await manager.post("/team/attendance/clock-in", { employeeIds: [outsider.employeeId] }).expect(404);
    await manager.get(`/team/attendance?employeeId=${outsider.employeeId}`).expect(200).then((r) => expect(r.body.data).toEqual([]));

    // Their own request is not in their team.
    const own = (await owner.post("/leaves", { employeeId: manager.employeeId, ...leave(monday) }).expect(201)).body.data.id;
    await manager.post(`/team/leaves/${own}/approve`).expect(404);

    // Given the other employee through the scope, the second manager now may.
    await owner.put(`/employees/${second.employeeId}/manager-scope`, { employeeIds: [outsider.employeeId] }).expect(200);
    await second.post(`/team/leaves/${other}/approve`).expect(200);
    await manager.post(`/team/leaves/${other}/cancel`).expect(404);
  });

  it("clocks team members in and out at the present time", async () => {
    await manager.post("/team/attendance/clock-in", { employeeIds: [report.employeeId], date: "2026-01-05", time: "09:00" }).expect(201);
    const open = (await manager.get("/team/attendance/board").expect(200)).body.data.clockOut;
    expect(open).toHaveLength(1);
    // The typed date was not used.
    expect(open[0].inDate).not.toBe("2026-01-05");
    await second.post("/team/attendance/clock-out", { ids: [open[0].id] }).expect(200);
    const sheet = (await report.get("/me/attendance").expect(200)).body.data;
    expect(sheet).toMatchObject([{ employeeId: report.employeeId, inSource: expect.any(String) }]);
    expect(sheet[0].outTime).not.toBe("");
    expect((await outsider.get("/me/attendance").expect(200)).body.data).toEqual([]);
  });

  it("loses the role's actions when the role is edited", async () => {
    const role = (await owner.get("/roles").expect(200)).body.data.find((r: { dashboard: string }) => r.dashboard === "MANAGER");
    await owner.put(`/roles/${role.id}`, { name: "Renamed", permissions: ["team.employees.view"] }).expect(200);
    const after = (await owner.get("/roles").expect(200)).body.data.find((r: { id: string }) => r.id === role.id);
    expect(after).toMatchObject({ name: "Manager", permissions: ["team.employees.view"] });
    await manager.get("/team").expect(200);
    await manager.get("/team/leaves").expect(403);
    await owner.put(`/roles/${role.id}`, { name: "Manager", permissions: ["roles.manage"] }).expect(400);
    await owner.del(`/roles/${role.id}`).expect(409);
  });
});

describe("attendance modes", () => {
  const office = { latitude: 31.5204, longitude: 74.3587 };
  const near = { latitude: 31.5206, longitude: 74.3587 }; // about 22 m north
  const far = { latitude: 31.53, longitude: 74.3587 }; // about 1 km north
  const mode = (value: string) => owner.patch("/settings", { attendance: { scope: "GLOBAL", mode: value, lockDate: "" } }).expect(200);
  const place = (name: string, employeeIds: string[]) =>
    ({ name, radius: "50", latitude: String(office.latitude), longitude: String(office.longitude), employeeIds });

  it("checks the location going in and out when Onsite", async () => {
    await mode("Onsite");
    // No location is set up for this person yet.
    await owner.post("/locations", place("Head office", [report.employeeId])).expect(201);
    expect((await outsider.post("/me/attendance/clock-in", near).expect(409)).body.message).toContain("No attendance location");
    expect((await report.get("/me/attendance/status").expect(200)).body.data).toMatchObject({ mode: "Onsite", needsLocation: true, open: null, locations: [{ name: "Head office", radius: 50 }] });
    await report.post("/me/attendance/clock-in").expect(400);
    await report.post("/me/attendance/clock-in", { latitude: near.latitude }).expect(400);
    expect((await report.post("/me/attendance/clock-in", far).expect(409)).body.message).toContain("outside its 50 m radius");
    await report.post("/me/attendance/clock-in", near).expect(200);
    await report.post("/me/attendance/clock-in", near).expect(409);
    await report.post("/me/attendance/clock-out", far).expect(409);
    await report.post("/me/attendance/clock-out", near).expect(200);
    await report.post("/me/attendance/clock-out", near).expect(409);
  });

  it("checks only the way in when Flexible Check-out, and nothing when Flexible", async () => {
    await mode("Flexible Check-out");
    await report.post("/me/attendance/clock-in", far).expect(409);
    await report.post("/me/attendance/clock-in", near).expect(200);
    await report.post("/me/attendance/clock-out").expect(200);
    await mode("Flexible");
    await outsider.post("/me/attendance/clock-in").expect(200);
    await outsider.post("/me/attendance/clock-out").expect(200);
    const sources = (await report.get("/me/attendance").expect(200)).body.data.map((r: { inSource: string }) => r.inSource);
    expect(sources).toContain("Self (Head office)");
  });

  it("uses each person's own mode where modes are per employee", async () => {
    await owner.patch("/settings", { attendance: { scope: "EMPLOYEE", mode: "Flexible", lockDate: "" } }).expect(200);
    await owner.put("/attendance-modes", { modes: [{ employeeId: outsider.employeeId, mode: "Onsite" }] }).expect(200);
    await outsider.post("/me/attendance/clock-in").expect(400);
    await report.post("/me/attendance/clock-in").expect(200);
    await owner.post("/locations", place("Unknown people", [owner.companyId])).expect(400);
  });
});
