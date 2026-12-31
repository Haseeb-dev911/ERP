/**
 * One or more tests for each finding of the security review of the access, team and printing work.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { login, mailedToken, newEmail, outbox, PASSWORD } from "../../payroll/tests/helpers";
import {
  addEmployee, assignPolicies, binary, cleanUp, giveAccess, hrClient, invitation, leavePolicy, periodMonday, setup, signUpHr, start, textOf, visitor, type Hr, type Setup,
} from "./helpers";

let owner: Hr;
let s: Setup;
let annual: string;

beforeAll(async () => {
  await start();
  owner = await signUpHr();
  s = await setup(owner);
  annual = (await owner.post("/leave-policies", leavePolicy()).expect(201)).body.data.id;
});
afterAll(cleanUp);

const roleId = async (name: string) => (await owner.get("/roles").expect(200)).body.data.find((r: { name: string }) => r.name === name).id as string;

const newToken = async (c: ReturnType<typeof hrClient>, email: string, employeeId: string | null, access: object[]) => {
  await c.post("/invitations", { email, employeeId, access }).expect(201);
  return mailedToken(email);
};
const accept = async (token: string) =>
  invitation(await visitor(), "accept", { companyId: owner.companyId, token, name: "Staff Person", password: PASSWORD });

/** An employee given the HR side by the owner, signed in. */
async function staff(firstName: string, role: string) {
  const employeeId = await addEmployee(owner, s, firstName);
  const email = newEmail();
  await accept(await newToken(owner, email, employeeId, [{ dashboard: "HR", roleId: role }]));
  const session = await login(email);
  return { ...hrClient(session.agent, session.csrf, owner.companyId), employeeId, email };
}

const onPolicy = async (employeeId: string) => assignPolicies(owner, employeeId, { workPolicyId: s.workPolicyId, annualPolicyId: annual });

describe("HR staff and their own record", () => {
  it("cannot change their own balance or approvers, though the owner can", async () => {
    const hr = await staff("Hina", await roleId("HR Administrator"));
    await onPolicy(hr.employeeId);
    const colleague = await addEmployee(owner, s, "Danish");
    await onPolicy(colleague);
    const date = await periodMonday(owner);
    const gift = { category: "ANNUAL", allowance: "30", date };

    await hr.post(`/employees/${hr.employeeId}/adjustments`, gift).expect(403);
    await hr.post(`/employees/${colleague}/adjustments`, gift).expect(201);
    await owner.post(`/employees/${hr.employeeId}/adjustments`, gift).expect(201);

    const leave = (await owner.post("/leaves", { employeeId: hr.employeeId, category: "ANNUAL", fromDate: date, toDate: date }).expect(201)).body.data.id;
    await owner.post(`/leaves/${leave}/approve`).expect(200);
    await hr.post(`/leaves/${leave}/cancel`).expect(403);

    const mine = (await owner.get(`/employees/${hr.employeeId}`).expect(200)).body.data.employment;
    const same = { departmentId: s.departmentId, designationId: s.designationId, teamId: s.teamId, joiningDate: "2024-01-01", status: "ACTIVE" };
    expect(mine.joiningDate).toBe("2024-01-01");
    await hr.put(`/employees/${hr.employeeId}/employment`, same).expect(200);
    await hr.put(`/employees/${hr.employeeId}/employment`, { ...same, leaveApproverIds: [colleague] }).expect(403);
  });
});

describe("HR staff and access", () => {
  it("cannot make a manager whose team holds them, or change their own team", async () => {
    const hr = await staff("Imran", await roleId("HR Administrator"));
    const spare = await addEmployee(owner, s, "Spare");
    await hr.post("/invitations", { email: newEmail(), employeeId: spare, access: [{ dashboard: "MANAGER" }], scope: { employeeIds: [hr.employeeId] } }).expect(403);
    await hr.post("/invitations", { email: newEmail(), employeeId: spare, access: [{ dashboard: "MANAGER" }], scope: { teamIds: [s.teamId] } }).expect(403);
    await hr.put(`/employees/${spare}/manager-scope`, { employeeIds: [hr.employeeId] }).expect(403);
    await hr.put(`/employees/${hr.employeeId}/manager-scope`, { employeeIds: [spare] }).expect(403);
    await hr.put(`/employees/${spare}/manager-scope`, { employeeIds: [] }).expect(200);
    await owner.put(`/employees/${spare}/manager-scope`, { employeeIds: [hr.employeeId] }).expect(200);
  });

  it("cannot hand out a manager login that does more than their own role", async () => {
    await owner.post("/roles", { name: "User admin", permissions: ["employees.view", "roles.manage"] }).expect(201);
    const limited = await staff("Junaid", await roleId("User admin"));
    const person = await addEmployee(owner, s, "Kiran");
    await limited.post("/invitations", { email: newEmail(), employeeId: person, access: [{ dashboard: "MANAGER" }] }).expect(403);
    await limited.put(`/employees/${person}/manager-scope`, { teamIds: [] }).expect(403);
    await limited.post("/invitations", { email: newEmail(), employeeId: person, access: [{ dashboard: "EMPLOYEE" }] }).expect(201);
  });

  it("sends an employee's login only to their work email, and the owner is told", async () => {
    const hr = await staff("Laiba", await roleId("HR Administrator"));
    const work = newEmail();
    const person = await addEmployee(owner, s, "Mina");
    await owner.put(`/employees/${person}/personal`, { firstName: "Mina", lastName: "Khan", preferredName: "Mina Khan", groupId: (await owner.get("/options")).body.data.lists.group[0].id, email: work }).expect(200);

    await hr.post("/invitations", { email: newEmail(), employeeId: person, access: [{ dashboard: "EMPLOYEE" }] }).expect(400);
    await hr.post("/invitations", { email: work, employeeId: person, access: [{ dashboard: "EMPLOYEE" }] }).expect(201);
    const told = (await owner.get("/notifications").expect(200)).body.data.items.map((n: { body: string }) => n.body);
    expect(told.some((body: string) => body.includes(work))).toBe(true);
    await owner.post("/invitations", { email: newEmail(), employeeId: person, access: [{ dashboard: "EMPLOYEE" }] }).expect(201);
  });

  it("cannot replace the owner's HR invitation, or leave their own invitations behind", async () => {
    const administrator = await roleId("HR Administrator");
    const hr = await staff("Nadia", administrator);
    const person = await addEmployee(owner, s, "Osman");
    const address = newEmail();
    const owners = await newToken(owner, address, person, [{ dashboard: "HR", roleId: administrator }]);
    // Neither another address for that employee, nor the same address again, nor for someone else.
    await hr.post("/invitations", { email: newEmail(), employeeId: person, access: [{ dashboard: "EMPLOYEE" }] }).expect(400);
    await hr.post("/invitations", { email: address, employeeId: person, access: [{ dashboard: "EMPLOYEE" }] }).expect(409);
    const other = await addEmployee(owner, s, "Other");
    await hr.post("/invitations", { email: address, employeeId: other, access: [{ dashboard: "EMPLOYEE" }] }).expect(409);
    expect((await accept(owners)).status).toBe(200);

    const later = await addEmployee(owner, s, "Parveen");
    const sent = await newToken(hr, newEmail(), later, [{ dashboard: "EMPLOYEE" }]);
    const hrUser = (await owner.get("/users").expect(200)).body.data.find((u: { email: string }) => u.email === hr.email);
    await owner.del(`/users/${hrUser.id}/access`).expect(200);
    expect((await accept(sent)).status).toBe(400);
  });

  it("cannot change a role that other HR users hold", async () => {
    await owner.post("/roles", { name: "Shared", permissions: ["employees.view", "roles.manage"] }).expect(201);
    const shared = await roleId("Shared");
    const first = await staff("Qasim", shared);
    await staff("Rabia", shared);
    await first.put(`/roles/${shared}`, { name: "Shared", permissions: ["employees.view"] }).expect(403);
    await owner.put(`/roles/${shared}`, { name: "Shared", permissions: ["employees.view", "roles.manage"] }).expect(200);
  });

  it("loses the HR side when their employment ends", async () => {
    const hr = await staff("Saad", await roleId("HR Administrator"));
    await hr.get("/employees").expect(200);
    await owner.put(`/employees/${hr.employeeId}/employment`, {
      departmentId: s.departmentId, designationId: s.designationId, teamId: s.teamId, joiningDate: "2024-01-01", status: "TERMINATED", leavingDate: "2025-01-31",
    }).expect(200);
    await hr.get("/employees").expect(403);
  });
});

describe("what else follows from a person's access", () => {
  it("prints no profile details for someone who may not open profiles", async () => {
    const person = await addEmployee(owner, s, "Zara");
    const group = (await owner.get("/options").expect(200)).body.data.lists.group[0].id;
    await owner.put(`/employees/${person}/personal`, { firstName: "Zara", lastName: "Khan", groupId: group, dateOfBirth: "1990-07-23", personalMobile: "0300-7654321" }).expect(200);
    await owner.post("/roles", { name: "Leave viewer", permissions: ["employees.view", "leaves.view"] }).expect(201);
    const viewer = await staff("Aslam", await roleId("Leave viewer"));
    const printed = async (who: { get: Hr["get"] }) => textOf((await binary(who.get(`/print/leave?employeeId=${person}`)).expect(200)).body as Buffer);
    expect(await printed(owner)).toContain("0300-7654321");
    expect(await printed(viewer)).not.toContain("0300-7654321");
  });

  it("checks the permission behind an employee's own attachments", async () => {
    const employeeId = await addEmployee(owner, s, "Bilal");
    const me = await giveAccess(owner, employeeId, "EMPLOYEE");
    const typeId = (await owner.post("/expense-types", { name: "Meals", active: true }).expect(201)).body.data.id;
    const expense = (await me.post("/me/expenses", { typeId, date: "2025-01-06", amount: "50" }).expect(201)).body.data.id;
    const file = { ownerType: "expense", ownerId: expense, name: "receipt.pdf", data: Buffer.from("%PDF-1.4 r").toString("base64") };
    const fileId = (await me.post("/me/files", file).expect(201)).body.data.id;

    const role = (await owner.get("/roles").expect(200)).body.data.find((r: { name: string }) => r.name === "Employee");
    await owner.put(`/roles/${role.id}`, { name: "Employee", permissions: role.permissions.filter((p: string) => !p.startsWith("self.expenses")) }).expect(200);
    await me.post("/me/files", file).expect(403);
    await me.get(`/me/files?ownerType=expense&ownerId=${expense}`).expect(403);
    await me.get(`/me/files/${fileId}`).expect(403);
    await owner.put(`/roles/${role.id}`, { name: "Employee", permissions: role.permissions }).expect(200);
  });

  it("tells nothing to someone whose employment has ended", async () => {
    const approver = await addEmployee(owner, s, "Chand");
    const report = await addEmployee(owner, s, "Dua", { leaveApproverIds: [approver] });
    await onPolicy(report);
    const manager = await giveAccess(owner, approver, "MANAGER");
    const employee = await giveAccess(owner, report, "EMPLOYEE");
    const told = async () => outbox.filter((m) => m.to === manager.email && !m.text.includes("accept-invite")).length;
    await owner.patch("/settings", { notifications: { leaveRequest: { enabled: true, subject: "Leave asked", text: "{employee_name}" } } }).expect(200);
    const ask = async (weeks: number) => {
      const day = await periodMonday(owner, weeks);
      await employee.post("/me/leaves", { category: "ANNUAL", fromDate: day, toDate: day }).expect(201);
    };
    await ask(3);
    const before = await told();
    expect(before).toBe(1);

    await owner.put(`/employees/${approver}/employment`, {
      departmentId: s.departmentId, designationId: s.designationId, teamId: s.teamId, joiningDate: "2024-01-01", status: "TERMINATED", leavingDate: "2025-01-31",
    }).expect(200);
    await ask(4);
    expect(await told()).toBe(before);
  });

  it("stops one person's actions from flooding another", async () => {
    const approver = await addEmployee(owner, s, "Ehsan");
    const manager = await giveAccess(owner, approver, "MANAGER");
    const asker = async (name: string) => {
      const id = await addEmployee(owner, s, name, { leaveApproverIds: [approver] });
      await onPolicy(id);
      return giveAccess(owner, id, "EMPLOYEE");
    };
    const [keen, other] = [await asker("Fahad"), await asker("Ghazal")];
    await owner.patch("/settings", { notifications: { leaveRequest: { enabled: true, subject: "Leave waiting", text: "{employee_name}" } } }).expect(200);
    const emails = () => outbox.filter((m) => m.to === manager.email && m.subject === "Leave waiting").length;
    const ask = async (who: typeof keen, weeks: number) => {
      const day = await periodMonday(owner, weeks);
      await who.post("/me/leaves", { category: "ANNUAL", fromDate: day, toDate: day }).expect(201);
    };

    for (let week = 10; week < 22; week++) await ask(keen, week);
    expect(emails()).toBe(10);
    // Every request is still listed in the app, and another person's still arrives by email.
    const listed = (await manager.get("/notifications").expect(200)).body.data.items.filter((n: { title: string }) => n.title === "Leave waiting");
    expect(listed).toHaveLength(12);
    await ask(other, 10);
    expect(emails()).toBe(11);
  });
});

describe("a manager's reach", () => {
  it("does not include leave through being only the expense approver", async () => {
    const boss = await addEmployee(owner, s, "Tariq");
    const spender = await addEmployee(owner, s, "Usman", { expenseApproverIds: [boss] });
    const report = await addEmployee(owner, s, "Vania", { leaveApproverIds: [boss] });
    for (const id of [spender, report]) await onPolicy(id);
    const date = await periodMonday(owner, 1);
    const away = (await owner.post("/leaves", { employeeId: spender, category: "ANNUAL", fromDate: date, toDate: date }).expect(201)).body.data.id;
    const manager = await giveAccess(owner, boss, "MANAGER");

    const seen = (await manager.get("/team/leaves").expect(200)).body.data as { employeeId: string }[];
    expect(seen.some((l) => l.employeeId === spender)).toBe(false);
    await manager.post(`/team/leaves/${away}/approve`).expect(404);
    // Still listed as one of their people.
    expect(((await manager.get("/team").expect(200)).body.data as { id: string }[]).map((e) => e.id).sort()).toEqual([spender, report].sort());
    // Others in the same HR team are not named as clashes.
    const preview = (await manager.post("/team/leaves/preview", { employeeId: report, category: "ANNUAL", fromDate: date, toDate: date }).expect(200)).body.data;
    expect(preview.conflicts).toEqual([]);
  });

  it("shows leave types on the team calendar only with leave viewing", async () => {
    const boss = await addEmployee(owner, s, "Waqar");
    const report = await addEmployee(owner, s, "Yasmin", { leaveApproverIds: [boss] });
    await onPolicy(report);
    const date = await periodMonday(owner, 2);
    await owner.post("/leaves", { employeeId: report, category: "ANNUAL", fromDate: date, toDate: date, notes: "Private reason" }).expect(201);
    const manager = await giveAccess(owner, boss, "MANAGER");
    expect(JSON.stringify((await manager.get(`/team/calendar?start=${date}`).expect(200)).body)).toContain("Private reason");

    const role = await roleId("Manager");
    await owner.put(`/roles/${role}`, { name: "Manager", permissions: ["team.calendar.view"] }).expect(200);
    const without = JSON.stringify((await manager.get(`/team/calendar?start=${date}`).expect(200)).body);
    expect(without).not.toContain("Private reason");
  });
});
