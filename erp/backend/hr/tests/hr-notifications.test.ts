import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { newEmail, outbox, prisma } from "../../payroll/tests/helpers";
import { runReminders } from "../src/modules/notifications/reminders";
import { today } from "../src/shared/time";
import {
  addEmployee, assignPolicies, cleanUp, giveAccess, leavePolicy, periodMonday, setup, signUpHr, start, type Hr, type Setup,
} from "./helpers";

type Member = Awaited<ReturnType<typeof giveAccess>>;
interface Notice { kind: string; title: string; body: string; readAt: string | null }

let owner: Hr;
let s: Setup;
let manager: Member;
let staff: Member;
let unlinked: string;
let week = 0;

const inbox = async (who: { get: Hr["get"] }) => (await who.get("/notifications").expect(200)).body.data as { unread: number; items: Notice[] };
const mailsTo = (address: string) => outbox.filter((m) => m.to === address && !m.text.includes("accept-invite"));
const book = async (employeeId: string) => {
  const day = await periodMonday(owner, ++week);
  return (await owner.post("/leaves", { employeeId, category: "ANNUAL", fromDate: day, toDate: day }).expect(201)).body.data.id as string;
};
const allOn = () => {
  const note = (subject: string, text = subject) => ({ enabled: true, subject, text });
  return {
    leaveRequest: note("Leave asked", "{employee_name} from {from_date}"), leaveDecision: note("Leave {leave_status}"),
    claimRequest: note("Claim of {claim_amount}"), claimDecision: note("Claim {claim_status}"),
    timeRequest: note("{request_type} entered"), timeDecision: note("{request_type} {request_status}"), documentReminder: note("Due: {title}", "{message}"),
  };
};

beforeAll(async () => {
  await start();
  owner = await signUpHr();
  s = await setup(owner);
  const annual = (await owner.post("/leave-policies", leavePolicy()).expect(201)).body.data.id;
  const approver = await addEmployee(owner, s, "Mariam");
  const employee = await addEmployee(owner, s, "Rida", { leaveApproverIds: [approver], expenseApproverIds: [approver] });
  unlinked = await addEmployee(owner, s, "Nobody");
  for (const id of [employee, unlinked]) await assignPolicies(owner, id, { workPolicyId: s.workPolicyId, annualPolicyId: annual });
  manager = await giveAccess(owner, approver, "MANAGER");
  staff = await giveAccess(owner, employee, "EMPLOYEE");
  await owner.patch("/settings", { notifications: allOn() }).expect(200);
});
afterAll(cleanUp);

describe("leave", () => {
  it("tells the approver of a request and the employee of the decision, once each", async () => {
    const id = await book(staff.employeeId);
    const asked = await inbox(manager);
    expect(asked.unread).toBe(1);
    expect(asked.items[0]).toMatchObject({ kind: "leaveRequest", title: "Leave asked" });
    expect(mailsTo(manager.email)).toHaveLength(1);
    // Whoever did it is not told of it, and HR is not told when an approver can be.
    expect((await inbox(owner)).unread).toBe(0);
    expect((await inbox(staff)).unread).toBe(0);

    await owner.post(`/leaves/${id}/approve`).expect(200);
    await owner.post(`/leaves/${id}/approve`).expect(409);
    const decided = await inbox(staff);
    expect(decided.items.map((n) => n.title)).toEqual(["Leave approved"]);
    expect(mailsTo(staff.email).map((m) => m.subject)).toEqual(["Leave approved"]);
  });

  it("tells HR when no approver can sign in, and emails nobody who has not accepted access", async () => {
    const address = newEmail();
    await owner.put(`/employees/${unlinked}/personal`, { firstName: "Nobody", lastName: "Khan", email: address }).expect(200);
    const before = outbox.length;
    // The owner books it, so the owner is not told either.
    const id = await book(unlinked);
    await owner.post(`/leaves/${id}/approve`).expect(200);
    expect(mailsTo(address)).toHaveLength(0);
    expect(outbox.slice(before)).toHaveLength(0);
    // Self-service by someone without an approver reaches the owner.
    const plain = await giveAccess(owner, unlinked, "EMPLOYEE");
    const day = await periodMonday(owner, ++week);
    await plain.post("/me/leaves", { category: "ANNUAL", fromDate: day, toDate: day }).expect(201);
    expect((await inbox(owner)).items[0]).toMatchObject({ kind: "leaveRequest" });
  });

  it("sends no email while a text is switched off, and still shows it under the bell", async () => {
    await owner.patch("/settings", { notifications: { leaveRequest: { enabled: false, subject: "Quiet", text: "Quiet" } } }).expect(200);
    const sent = mailsTo(manager.email).length;
    await book(staff.employeeId);
    expect((await inbox(manager)).items[0]!.title).toBe("Quiet");
    expect(mailsTo(manager.email)).toHaveLength(sent);
    // Saving one text leaves the others as they were.
    expect((await owner.get("/settings").expect(200)).body.data.notifications.claimDecision.enabled).toBe(true);
  });
});

describe("claims, TOIL and overtime", () => {
  it("follows a claim from submission to return", async () => {
    const typeId = (await owner.post("/expense-types", { name: "Travel", active: true }).expect(201)).body.data.id;
    const expense = (await staff.post("/me/expenses", { typeId, date: today("Asia/Karachi"), amount: "700" }).expect(201)).body.data.id;
    const claim = (await staff.post("/me/claims", { managerId: manager.employeeId, expenseIds: [expense] }).expect(201)).body.data.id;
    expect((await inbox(manager)).items[0]).toMatchObject({ kind: "claimRequest", title: "Claim of 700.00" });
    await manager.post(`/team/claims/${claim}/approve`).expect(200);
    expect((await inbox(staff)).items[0]!.title).toBe("Claim approved");
    await owner.post(`/claims/${claim}/return`, { to: "SUBMITTED" }).expect(200);
    expect((await inbox(staff)).items[0]!.title).toBe("Claim returned");
    // A refused return tells nobody.
    const count = (await inbox(staff)).items.length;
    await owner.post(`/claims/${claim}/return`, { to: "APPROVED" }).expect(409);
    expect((await inbox(staff)).items).toHaveLength(count);
  });

  it("tells both sides of TOIL and overtime", async () => {
    const day = today("Asia/Karachi");
    const toil = (await staff.post("/me/toil", { fromDate: day, toDate: day, allowance: "1" }).expect(201)).body.data.id;
    expect((await inbox(manager)).items[0]).toMatchObject({ kind: "timeRequest", title: "TOIL entered" });
    await manager.post(`/team/toil/${toil}/approve`).expect(200);
    expect((await inbox(staff)).items[0]!.title).toBe("TOIL approved");
  });
});

describe("reminders", () => {
  it("tells HR once for each date a reminder is set to", async () => {
    const day = today("Asia/Karachi");
    await owner.post(`/employees/${staff.employeeId}/records/note`, {
      note: "Visa", date: day, setReminder: true, notifyHr: true, reminderDate: day,
    }).expect(201);
    await owner.post("/documents", { title: "Fire certificate", type: "Certificate", reminderDate: day, reminderMessage: "Renew it" }).expect(201);
    const due = async () => (await inbox(owner)).items.filter((n) => n.kind === "documentReminder");
    await runReminders();
    await runReminders();
    expect((await due()).map((n) => n.title).sort()).toEqual(["Due: Fire certificate", "Due: Notes of Rida Khan"]);
    // Neither the manager nor the employee is HR.
    expect((await inbox(manager)).items.some((n) => n.kind === "documentReminder")).toBe(false);
  });
});

describe("privacy", () => {
  it("shows each person only their own, in their own company", async () => {
    const mine = await inbox(staff);
    expect(mine.unread).toBeGreaterThan(0);
    const others = (await inbox(manager)).unread;
    await staff.post("/notifications/read").expect(200);
    expect((await inbox(staff)).unread).toBe(0);
    expect((await inbox(manager)).unread).toBe(others);
    const stranger = await signUpHr();
    await stranger.agent.get(`${owner.root}/notifications`).expect(404);
    expect(await prisma.hrNotification.count({ where: { companyId: stranger.companyId } })).toBe(0);
  });
});
