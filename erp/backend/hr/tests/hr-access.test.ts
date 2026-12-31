import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { login, mailedToken, newEmail, outbox, PASSWORD, prisma } from "../../payroll/tests/helpers";
import { addEmployee, assignPolicies, cleanUp, hrClient, invitation, leavePolicy, newUser, setup, signUpHr, start, visitor, type Hr, type Setup } from "./helpers";

let owner: Hr;
let other: Hr;
let s: Setup;
/** An employee of the other company, to prove it cannot be reached. */
let foreign: string;

beforeAll(async () => {
  await start();
  owner = await signUpHr();
  other = await signUpHr();
  s = await setup(owner);
  foreign = await addEmployee(other, await setup(other), "Foreign");
});
afterAll(cleanUp);

const EMPLOYEE = [{ dashboard: "EMPLOYEE" }];
const mailTo = (address: string) => [...outbox].reverse().find((m) => m.to === address);
const userId = async (email: string) => (await prisma.user.findUniqueOrThrow({ where: { email } })).id;
const companies = async (who: { agent: Hr["agent"] }) => (await who.agent.get("/api/v1/hr/companies").expect(200)).body.data as { id: string; role: string; dashboards: string[] }[];
const roleId = async (c: Hr, name: string) => (await c.get("/roles").expect(200)).body.data.find((r: { name: string }) => r.name === name).id as string;

/** Invites an employee and returns the emailed token. */
async function invite(c: ReturnType<typeof hrClient>, employeeId: string | null, email: string, access: object[] = EMPLOYEE, extra: object = {}) {
  const res = await c.post("/invitations", { email, employeeId, access, ...extra }).expect(201);
  expect(res.body.data).toMatchObject({ status: "INVITED", emailSent: true });
  return mailedToken(email.trim().toLowerCase());
}

async function accept(companyId: string, token: string, name = "Invited Person") {
  const guest = await visitor();
  await invitation(guest, "accept", { companyId, token, name, password: PASSWORD }).expect(200);
}

/** An employee who has accepted an invitation, signed in. */
async function member(c: Hr, setupOf: Setup, firstName: string, access: object[] = EMPLOYEE) {
  const employeeId = await addEmployee(c, setupOf, firstName);
  const email = newEmail();
  await accept(c.companyId, await invite(c, employeeId, email, access), firstName);
  const session = await login(email);
  return { ...hrClient(session.agent, session.csrf, c.companyId), email, employeeId };
}

describe("inviting an employee", () => {
  it("gives nothing until the emailed link is used, then signs them into that company only", async () => {
    const employeeId = await addEmployee(owner, s, "Ayesha");
    const before = await prisma.employee.count({ where: { companyId: owner.companyId } });
    const email = newEmail();
    const token = await invite(owner, employeeId, ` ${email.toUpperCase()} `);

    const mail = mailTo(email)!;
    expect(mail.text).toContain("/accept-invite?company=");
    expect(mail.text.toLowerCase()).not.toContain("password=");
    expect(await prisma.user.count({ where: { email } })).toBe(0);
    expect((await owner.get("/users").expect(200)).body.data).toHaveLength(1);
    expect((await owner.get("/invitations").expect(200)).body.data).toMatchObject([{ email, dashboards: "Employee", expired: false }]);
    // Only the hash is stored.
    expect(JSON.stringify(await prisma.hrInvitation.findMany({ where: { companyId: owner.companyId } }))).not.toContain(token);

    const guest = await visitor();
    const body = { companyId: owner.companyId, token };
    expect((await invitation(guest, "preview", body).expect(200)).body.data).toMatchObject({ company: "Arzen HR", email, dashboards: "Employee", needsPassword: true });
    await invitation(guest, "accept", body).expect(400);
    await invitation(guest, "accept", { ...body, name: "Ayesha Khan", password: "short" }).expect(400);
    await invitation(guest, "accept", { ...body, name: "Ayesha Khan", password: PASSWORD }).expect(200);

    const session = await login(email);
    expect(await companies(session)).toMatchObject([{ id: owner.companyId, role: "Employee", dashboards: ["EMPLOYEE"] }]);
    await session.agent.get(`${owner.root}/employees`).expect(403);
    await session.agent.get(`${other.root}/employees`).expect(404);
    await session.agent.get(`/api/v1/payroll/companies/${owner.companyId}/employees`).expect(404);
    // The same employee record, now with a login and a first work email.
    expect(await prisma.employee.count({ where: { companyId: owner.companyId } })).toBe(before);
    const stored = await prisma.hrEmployee.findFirstOrThrow({ where: { companyId: owner.companyId, employeeId }, include: { employee: true } });
    expect(stored.userId).toBe(await userId(email));
    expect(stored.employee.email).toBe(email);
    expect((await owner.get("/invitations").expect(200)).body.data).toEqual([]);

    // Single use.
    await invitation(await visitor(), "accept", { ...body, name: "Someone Else", password: PASSWORD }).expect(400);
  });

  it("refuses a link that is expired, revoked, replaced or for another company", async () => {
    const employeeId = await addEmployee(owner, s, "Bilal");
    const email = newEmail();
    const guest = await visitor();
    const attempt = (token: string, companyId = owner.companyId) => invitation(guest, "accept", { companyId, token, name: "Bilal Khan", password: PASSWORD });

    const first = await invite(owner, employeeId, email);
    await attempt(first, other.companyId).expect(400);
    await attempt("0".repeat(64)).expect(400);
    const row = () => prisma.hrInvitation.findFirstOrThrow({ where: { companyId: owner.companyId, email, revokedAt: null } });

    // Resending waits a minute, and only the newest link works.
    await owner.post(`/invitations/${(await row()).id}/resend`).expect(429);
    await prisma.hrInvitation.update({ where: { id: (await row()).id }, data: { sentAt: new Date(Date.now() - 61_000) } });
    await owner.post(`/invitations/${(await row()).id}/resend`).expect(200);
    const second = mailedToken(email);
    expect(second).not.toBe(first);
    await attempt(first).expect(400);

    await prisma.hrInvitation.update({ where: { id: (await row()).id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    await attempt(second).expect(400);
    expect((await owner.get("/invitations").expect(200)).body.data[0]).toMatchObject({ expired: true });

    const third = await invite(owner, employeeId, email);
    await owner.del(`/invitations/${(await row()).id}`).expect(200);
    await attempt(third).expect(400);
    expect(await prisma.user.count({ where: { email } })).toBe(0);
  });

  it("caps how often one address can be invited in a day", async () => {
    const employeeId = await addEmployee(owner, s, "Capped");
    const email = newEmail();
    for (let i = 0; i < 5; i++) await invite(owner, employeeId, email);
    const sent = outbox.filter((m) => m.to === email).length;
    await owner.post("/invitations", { email, employeeId, access: EMPLOYEE }).expect(429);
    expect(outbox.filter((m) => m.to === email)).toHaveLength(sent);
    // The refused one changed nothing: the last link still works.
    await accept(owner.companyId, mailedToken(email));
  });

  it("refuses an employee it cannot belong to", async () => {
    const employee = await member(owner, s, "Daud");
    await owner.post("/invitations", { email: newEmail(), employeeId: employee.employeeId, access: EMPLOYEE }).expect(409);
    const second = await addEmployee(owner, s, "Eman");
    await owner.post("/invitations", { email: employee.email, employeeId: second, access: EMPLOYEE }).expect(409);
    await owner.post("/invitations", { email: newEmail(), access: EMPLOYEE }).expect(400);
    await owner.post("/invitations", { email: newEmail(), employeeId: foreign, access: EMPLOYEE }).expect(404);
    await owner.post("/invitations", { email: newEmail(), employeeId: second, access: [{ dashboard: "EMPLOYEE", roleId: await roleId(other, "Employee") }] }).expect(400);
  });
});

describe("people who already have an account", () => {
  it("must be signed in as themselves, and keep their password", async () => {
    const person = await newUser();
    const employeeId = await addEmployee(owner, s, "Farah");
    const token = await invite(owner, employeeId, person.email);
    const body = { companyId: owner.companyId, token };

    const guest = await visitor();
    expect((await invitation(guest, "preview", body).expect(200)).body.data).toMatchObject({ needsPassword: false, signedIn: false });
    const refused = await invitation(guest, "accept", { ...body, name: "Attacker", password: "another-long-password" }).expect(403);
    expect(refused.body.code).toBe("SIGN_IN_REQUIRED");
    const someoneElse = await newUser();
    await invitation(someoneElse, "accept", body).expect(403);
    await invitation(person, "accept", body).expect(200);
    await login(person.email);
    expect((await companies(person)).map((c) => c.role)).toEqual(["Employee"]);
  });

  it("do not let an unverified sign-up for someone else's address keep its password", async () => {
    const email = newEmail();
    const squatter = await visitor();
    await squatter.agent.post("/api/v1/auth/signup").send({ name: "Squatter", email, password: "squatter-password" }).expect(201);
    const employeeId = await addEmployee(owner, s, "Ghazal");
    await accept(owner.companyId, await invite(owner, employeeId, email), "Ghazal Khan");
    await squatter.agent.post("/api/v1/auth/login").send({ email, password: "squatter-password" }).expect(401);
    await login(email);
  });

  it("belong to several companies with a different part in each", async () => {
    const first = await member(owner, s, "Hamid", [{ dashboard: "MANAGER" }, { dashboard: "EMPLOYEE" }]);
    // Their own company as well.
    await first.agent.post("/api/v1/hr/companies").set("x-csrf-token", first.csrf).send({ name: "Hamid Traders" }).expect(201);
    const theirs = await companies(first);
    expect(theirs.map((c) => c.role).sort()).toEqual(["Manager", "Owner"]);
    expect(theirs.find((c) => c.role === "Owner")!.dashboards).toEqual(["HR", "MANAGER"]);
    // Owning one company opens nothing more in the other.
    await first.get("/employees").expect(403);
    await first.get("/users").expect(403);
  });
});

describe("HR staff", () => {
  it("are invited only by the owner, and act only within their role", async () => {
    const hrRole = (await owner.post("/roles", { name: "People Ops", permissions: ["employees.view", "employees.add", "roles.manage"] }).expect(201)) && (await roleId(owner, "People Ops"));
    const email = newEmail();
    await accept(owner.companyId, await invite(owner, null, email, [{ dashboard: "HR", roleId: hrRole }]), "Ops Person");
    const session = await login(email);
    const ops = hrClient(session.agent, session.csrf, owner.companyId);
    await ops.get("/employees").expect(200);
    await ops.get("/leaves").expect(403);

    const employeeId = await addEmployee(owner, s, "Iqra");
    await ops.post("/invitations", { email: newEmail(), employeeId: null, access: [{ dashboard: "HR", roleId: hrRole }] }).expect(403);
    await invite(ops, employeeId, newEmail(), EMPLOYEE);
    // Cannot touch their own access, or the owner's.
    await ops.put(`/users/${await userId(email)}/access`, { access: [{ dashboard: "HR", roleId: hrRole }, { dashboard: "MANAGER" }] }).expect(403);
    await ops.del(`/users/${await userId(owner.email)}/access`).expect(403);
    await ops.post("/invitations", { email: owner.email, employeeId, access: EMPLOYEE }).expect(409);
    // Nor another HR person's.
    const second = newEmail();
    await accept(owner.companyId, await invite(owner, null, second, [{ dashboard: "HR", roleId: hrRole }]), "Second Ops");
    await ops.del(`/users/${await userId(second)}/access`).expect(403);
    await owner.del(`/users/${await userId(second)}/access`).expect(200);
  });
});

describe("managing access", () => {
  it("adds a dashboard at once for someone who already accepted, and takes it all away", async () => {
    const person = await member(owner, s, "Javed");
    const id = await userId(person.email);
    const granted = await owner.post("/invitations", { email: person.email, employeeId: person.employeeId, access: [{ dashboard: "MANAGER" }] }).expect(201);
    expect(granted.body.data).toMatchObject({ status: "GRANTED", emailSent: true });
    expect((await companies(person))[0]).toMatchObject({ role: "Manager", dashboards: ["MANAGER", "EMPLOYEE"] });

    await owner.put(`/users/${id}/access`, { access: EMPLOYEE }).expect(200);
    expect((await companies(person))[0]).toMatchObject({ dashboards: ["EMPLOYEE"] });

    await owner.del(`/users/${id}/access`).expect(200);
    expect(await companies(person)).toEqual([]);
    await person.get("/employees").expect(404);
    expect((await owner.get(`/employees/${person.employeeId}/access`).expect(200)).body.data.linked).toBeNull();
    // The account and the employee record stay.
    await login(person.email);
    await owner.get(`/employees/${person.employeeId}`).expect(200);
  });

  it("lets the owner link their own login to an employee record without an invitation", async () => {
    const employeeId = await addEmployee(owner, s, "Kamran");
    const res = await owner.post("/invitations", { email: owner.email, employeeId, access: EMPLOYEE }).expect(201);
    expect(res.body.data.status).toBe("GRANTED");
    const shown = (await owner.get(`/employees/${employeeId}/access`).expect(200)).body.data;
    expect(shown.linked).toMatchObject({ isOwner: true, access: [] });
    await owner.del(`/users/${await userId(owner.email)}/access`).expect(200);
  });

  it("records a manager's team and keeps it inside the company", async () => {
    const manager = await addEmployee(owner, s, "Laila");
    const report = await addEmployee(owner, s, "Mona");
    await invite(owner, manager, newEmail(), [{ dashboard: "MANAGER" }], { scope: { employeeIds: [report], teamIds: [s.teamId] } });
    expect((await owner.get(`/employees/${manager}/access`).expect(200)).body.data.scope).toMatchObject({ employeeIds: [report], teamIds: [s.teamId] });
    await owner.put(`/employees/${manager}/manager-scope`, { employeeIds: [foreign] }).expect(400);
    await owner.put(`/employees/${manager}/manager-scope`, { employeeIds: [manager] }).expect(400);
    await other.get(`/employees/${manager}/access`).expect(404);
  });

  it("is recorded in the activity log", async () => {
    const summaries = (await owner.get("/logs?search=access").expect(200)).body.data.rows.map((r: { summary: string }) => r.summary);
    expect(summaries.some((v: string) => v.startsWith("Accepted"))).toBe(true);
    expect(summaries.some((v: string) => v.startsWith("Removed"))).toBe(true);
  });
});

describe("nobody decides their own request", () => {
  it("blocks self-approval of leave, TOIL, overtime and claims, even for HR", async () => {
    const hr = [{ dashboard: "HR", roleId: await roleId(owner, "HR Administrator") }];
    const me = await member(owner, s, "Nadia", hr);
    await me.put(`/employees/${me.employeeId}/policy`, { publicHolidayAllowed: true, workPolicyId: s.workPolicyId }).expect(200);
    const colleague = await addEmployee(owner, s, "Omar");

    const overtime = { employeeId: me.employeeId, fromDate: "2026-02-02", toDate: "2026-02-02", requestedHours: 2, requestedMinutes: 0 };
    await me.post("/overtime", { ...overtime, approvedHours: 2, approvedMinutes: 0 }).expect(403);
    const overtimeId = (await me.post("/overtime", overtime).expect(201)).body.data.id;
    const toilId = (await me.post("/toil", { employeeId: me.employeeId, fromDate: "2026-02-03", toDate: "2026-02-03", allowance: "1" }).expect(201)).body.data.id;
    const refused = await me.post(`/overtime/${overtimeId}/approve`).expect(403);
    expect(refused.body.code).toBe("SELF_APPROVAL");
    await me.post(`/toil/${toilId}/approve`).expect(403);
    await me.post(`/toil/${toilId}/reject`).expect(403);

    await owner.post("/expense-types", { name: "Fuel", active: true }).expect(201);
    const typeId = (await owner.get("/expense-types").expect(200)).body.data[0].id;
    const expenseId = (await me.post("/expenses", { employeeId: me.employeeId, typeId, date: "2026-02-02", amount: "500" }).expect(201)).body.data.id;
    const claimId = (await me.post("/claims", { employeeId: me.employeeId, managerId: colleague, expenseIds: [expenseId] }).expect(201)).body.data.id;
    await me.post(`/claims/${claimId}/approve`).expect(403);
    await me.post(`/claims/${claimId}/return`, { to: "EXPENSES" }).expect(403);

    // Someone else can.
    await owner.post(`/overtime/${overtimeId}/approve`).expect(200);
    await owner.post(`/toil/${toilId}/approve`).expect(200);
    await owner.post(`/claims/${claimId}/approve`).expect(200);

    const leave = (await me.post("/leaves", { employeeId: me.employeeId, category: "TOIL", toilId, fromDate: "2026-02-09", toDate: "2026-02-09" }).expect(201)).body.data.id;
    await me.post(`/leaves/${leave}/approve`).expect(403);
    await owner.post(`/leaves/${leave}/approve`).expect(200);
    // Cancelling approved leave hands the days back, so that is not theirs to do either.
    expect((await me.post(`/leaves/${leave}/cancel`).expect(403)).body.code).toBe("SELF_APPROVAL");
    await owner.post(`/leaves/${leave}/cancel`).expect(200);

    // Withdrawing a request that is still waiting is not deciding it.
    const waiting = (await me.post("/leaves", { employeeId: me.employeeId, category: "TOIL", toilId, fromDate: "2026-02-09", toDate: "2026-02-09" }).expect(201)).body.data.id;
    await me.post(`/leaves/${waiting}/cancel`).expect(200);
  });
});

describe("pay figures and medical certificates", () => {
  it("need their own permissions", async () => {
    const role = { name: "Profiles only", permissions: ["employees.view", "profile.view", "profile.edit", "leaves.view", "leaves.add"] };
    await owner.post("/roles", role).expect(201);
    const clerk = await member(owner, s, "Pervez", [{ dashboard: "HR", roleId: await roleId(owner, "Profiles only") }]);
    const employeeId = await addEmployee(owner, s, "Qasim");
    const training = { title: "Safety", type: "", category: "", status: "", currency: "PKR", cost: "900", outcome: "Done" };
    const options = (await owner.get("/options").expect(200)).body.data.lists;
    Object.assign(training, { type: options.training_type[0].name, category: options.training_category[0].name, status: options.training_status[0].name });
    const job = { employer: "Before Ltd", jobTitle: "Clerk", startDate: "2020-01-01", endDate: "2021-01-01", salary: "55000" };

    await owner.post(`/employees/${employeeId}/records/training`, training).expect(201);
    await owner.post(`/employees/${employeeId}/records/previousEmployment`, job).expect(201);

    const seen = (await clerk.get(`/employees/${employeeId}/records/training`).expect(200)).body.data[0];
    expect(seen.cost).toBeUndefined();
    expect((await clerk.get(`/employees/${employeeId}/records/previousEmployment`).expect(200)).body.data[0].salary).toBeUndefined();
    expect((await clerk.get("/meta").expect(200)).body.data.kinds.previousEmployment.fields.map((f: { name: string }) => f.name)).not.toContain("salary");
    await clerk.post(`/employees/${employeeId}/records/previousEmployment`, job).expect(403);
    const { cost: _cost, ...withoutCost } = training;
    await clerk.put(`/employees/${employeeId}/records/training/${seen.id}`, { ...withoutCost, title: "Safety 2" }).expect(200);
    await clerk.put(`/employees/${employeeId}/records/training/${seen.id}`, { ...withoutCost, cost: "1" }).expect(403);
    expect((await owner.get(`/employees/${employeeId}/records/training`).expect(200)).body.data[0]).toMatchObject({ title: "Safety 2", cost: "900" });

    // A sick-leave certificate.
    await owner.post("/leave-policies", leavePolicy({ category: "SICK", name: "Sick 5", policyCode: "SI5", allowance: "5" })).expect(201);
    const sickPolicyId = (await owner.get("/leave-policies").expect(200)).body.data.find((p: { policyCode: string }) => p.policyCode === "SI5").id;
    await assignPolicies(owner, employeeId, { workPolicyId: s.workPolicyId, sickPolicyId });
    const leaveId = (await clerk.post("/leaves", { employeeId, category: "SICK", fromDate: "2026-02-16", toDate: "2026-02-16" }).expect(201)).body.data.id;
    const file = { ownerType: "leave", ownerId: leaveId, name: "note.pdf", data: Buffer.from("%PDF-1.4 test").toString("base64") };
    await clerk.post("/files", file).expect(201);
    await clerk.get(`/files?ownerType=leave&ownerId=${leaveId}`).expect(403);
    const fileId = (await owner.get(`/files?ownerType=leave&ownerId=${leaveId}`).expect(200)).body.data[0].id;
    await clerk.get(`/files/${fileId}`).expect(403);
    await clerk.del(`/files/${fileId}`).expect(403);
  });
});

// Last: it adds people to the company the tests above count.
describe("the employee list", () => {
  it("shows each person's roles only to those who manage access", async () => {
    const person = await member(owner, s, "Pervez");
    await owner.post("/roles", { name: "Lister", permissions: ["employees.view"] }).expect(201);
    const lister = await member(owner, s, "Rafiq", [{ dashboard: "HR", roleId: await roleId(owner, "Lister") }]);
    const list = async (who: Hr | typeof lister) => (await who.get("/employees").expect(200)).body.data as { id: string; roles?: string }[];
    const rows = await list(owner);
    expect(rows.find((r) => r.id === person.employeeId)?.roles).toBe("Employee");
    expect(rows.find((r) => r.id === lister.employeeId)?.roles).toBe("Lister");
    expect((await list(lister)).some((r) => "roles" in r)).toBe(false);
  });
});
