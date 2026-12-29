import type request from "supertest";
import { cleanUp as cleanUpPayroll, client, login, mailedToken, newEmail, PASSWORD, prisma, start, users } from "../../payroll/tests/helpers";
import { addDays, today, weekStart } from "../src/shared/time";

export { start };

export function hrClient(agent: ReturnType<typeof request.agent>, csrf: string, companyId: string) {
  const root = `/api/v1/hr/companies/${companyId}`;
  return {
    agent, csrf, root, companyId,
    get: (path: string) => agent.get(root + path),
    post: (path: string, body: object = {}) => agent.post(root + path).set("x-csrf-token", csrf).send(body),
    put: (path: string, body: object = {}) => agent.put(root + path).set("x-csrf-token", csrf).send(body),
    patch: (path: string, body: object = {}) => agent.patch(root + path).set("x-csrf-token", csrf).send(body),
    del: (path: string) => agent.delete(root + path).set("x-csrf-token", csrf),
  };
}

/** A verified, signed-in user without any company. */
export async function newUser() {
  const { app } = await import("../../payroll/tests/helpers");
  const { default: supertest } = await import("supertest");
  const email = newEmail();
  await supertest(app).post("/api/v1/auth/signup").send({ name: "Test HR", email, password: PASSWORD }).expect(201);
  await supertest(app).post("/api/v1/auth/verify-email").send({ token: mailedToken(email) }).expect(200);
  return { email, ...(await login(email)) };
}

/** A new user with an HR company, plus the payroll client for the same company. */
export async function signUpHr() {
  const user = await newUser();
  const company = (await user.agent.post("/api/v1/hr/companies").set("x-csrf-token", user.csrf).send({ name: "Arzen HR", timeZone: "Asia/Karachi" }).expect(201)).body.data;
  const id = company.id as string;
  return { ...hrClient(user.agent, user.csrf, id), email: user.email, payroll: client(user.agent, user.csrf, id) };
}
export type Hr = Awaited<ReturnType<typeof signUpHr>>;

export interface Setup { departmentId: string; designationId: string; teamId: string; workPolicyId: string }

export async function setup(c: Hr): Promise<Setup> {
  await c.post("/lists/team", { name: "Alpha" }).expect(201);
  const options = (await c.get("/options").expect(200)).body.data;
  return {
    departmentId: options.lists.department[0].id, designationId: options.lists.job_title[0].id,
    teamId: options.lists.team[0].id, workPolicyId: options.workPolicies[0].id,
  };
}

export const employment = (s: Setup, over: object = {}) => ({
  departmentId: s.departmentId, designationId: s.designationId, teamId: s.teamId, joiningDate: "2024-01-01", status: "ACTIVE", ...over,
});

/** An employee with the Employment tab filled in. */
export async function addEmployee(c: Hr, s: Setup, firstName: string, over: object = {}) {
  const id = (await c.post("/employees", { firstName, lastName: "Khan" }).expect(201)).body.data.id as string;
  await c.put(`/employees/${id}/employment`, employment(s, over)).expect(200);
  return id;
}

export const leavePolicy = (over: object = {}) => ({
  category: "ANNUAL", name: "Annual 14", policyCode: "AL14", allowance: "14", countBasis: "WORKING", active: true, allowDuringProbation: true, ...over,
});

export async function assignPolicies(c: Hr, employeeId: string, policies: object) {
  await c.put(`/employees/${employeeId}/policy`, { publicHolidayAllowed: true, ...policies }).expect(200);
}

/** The nth Monday (0 = first) of the active leave period. */
export async function periodMonday(c: Hr, n = 0) {
  const periods = (await c.get("/leave-periods").expect(200)).body.data as { status: string; startDate: string }[];
  const start = periods.find((p) => p.status === "ACTIVE")!.startDate;
  return addDays(weekStart(addDays(start, 6)), n * 7);
}

/** A Monday that is over: last week's, by Karachi's calendar. */
export const lastMonday = () => addDays(weekStart(today("Asia/Karachi")), -7);

/** Removes HR's rows before payroll's clean-up removes the employees and companies they hang off. */
export async function cleanUp() {
  const companies = (await prisma.company.findMany({ where: { owner: { email: { in: users } } } })).map((c) => c.id);
  const where = { companyId: { in: companies } };
  for (const model of [
    prisma.hrDocumentRead, prisma.hrDocument, prisma.hrFile, prisma.hrKudos, prisma.hrExpense, prisma.hrExpenseClaim, prisma.hrExpenseTag,
    prisma.hrExpenseType, prisma.hrLeave, prisma.hrLeaveAdjustment, prisma.hrToil, prisma.hrOvertime, prisma.hrAttendance, prisma.hrRecord,
    prisma.hrApprover, prisma.hrEmployee, prisma.hrHoliday, prisma.hrListValue, prisma.hrWorkPolicy, prisma.hrLeavePolicy, prisma.hrLeavePeriod,
    prisma.hrLocation, prisma.hrSettings, prisma.hrDashboardLayout, prisma.hrMember, prisma.hrRole,
  ]) {
    await (model as typeof prisma.hrMember).deleteMany({ where });
  }
  await cleanUpPayroll();
}
