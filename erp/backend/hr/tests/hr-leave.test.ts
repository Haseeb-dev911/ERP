import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addDays } from "../src/shared/time";
import { addEmployee, assignPolicies, cleanUp, leavePolicy, periodMonday, setup, signUpHr, start, type Hr, type Setup } from "./helpers";

let a: Hr;
let s: Setup;
let annual: string;
let monday: (n: number) => string;

async function employee(name: string, policy = annual) {
  const id = await addEmployee(a, s, name);
  await assignPolicies(a, id, { workPolicyId: s.workPolicyId, annualPolicyId: policy });
  return id;
}
const request = (employeeId: string, fromDate: string, toDate = fromDate, over: object = {}) => ({ employeeId, category: "ANNUAL", fromDate, toDate, ...over });
const balance = async (employeeId: string) =>
  (await a.get(`/employees/${employeeId}/leave`).expect(200)).body.data.balances.find((b: { category: string }) => b.category === "ANNUAL");

beforeAll(async () => {
  await start();
  a = await signUpHr();
  s = await setup(a);
  annual = (await a.post("/leave-policies", leavePolicy({ allowance: "5" })).expect(201)).body.data.id;
  const first = await periodMonday(a);
  monday = (n) => addDays(first, n * 7);
});
afterAll(cleanUp);

describe("leave booking", () => {
  it("previews without saving, counting working days only", async () => {
    const id = await employee("Preview");
    // Friday to Monday across a weekend: two working days.
    const preview = (await a.post("/leaves/preview", request(id, addDays(monday(1), 4), monday(2))).expect(200)).body.data;
    expect(preview).toMatchObject({ units: 2, available: "5.00", exceeding: "0.00", problems: [] });
    expect((await a.get(`/leaves?employeeId=${id}`)).body.data).toEqual([]);
  });

  it("counts a pending request against the balance and never exceeds the allowance", async () => {
    const id = await employee("Quota");
    await a.post("/leaves", request(id, monday(1), addDays(monday(1), 2))).expect(201);
    expect(await balance(id)).toMatchObject({ pending: "3.00", approved: "0.00", available: "2.00" });
    const refused = await a.post("/leaves", request(id, monday(3), addDays(monday(3), 2))).expect(409);
    expect(refused.body.message).toContain("exceeding allowance: 1.00");
    await a.post("/leaves", request(id, monday(1))).expect(409); // same dates
  });

  it("moves days from pending to approved, and returns them when cancelled", async () => {
    const id = await employee("Flow");
    const leave = (await a.post("/leaves", request(id, monday(1), addDays(monday(1), 1))).expect(201)).body.data.id;
    await a.post(`/leaves/${leave}/approve`).expect(200);
    await a.post(`/leaves/${leave}/approve`).expect(409);
    await a.post(`/leaves/${leave}/reject`).expect(409);
    expect(await balance(id)).toMatchObject({ approved: "2.00", pending: "0.00", available: "3.00" });
    await a.del(`/leaves/${leave}`).expect(409);
    await a.post(`/leaves/${leave}/cancel`).expect(200);
    expect(await balance(id)).toMatchObject({ approved: "0.00", available: "5.00" });
    await a.del(`/leaves/${leave}`).expect(200);
  });

  it("books two halves of one day but not the same half twice", async () => {
    const id = await employee("Halves");
    await a.post("/leaves", request(id, monday(1), monday(1), { fromHalf: "FIRST" })).expect(201);
    await a.post("/leaves", request(id, monday(1), monday(1), { fromHalf: "SECOND" })).expect(201);
    await a.post("/leaves", request(id, monday(1), monday(1), { fromHalf: "FIRST" })).expect(409);
    expect(await balance(id)).toMatchObject({ pending: "1.00", available: "4.00" });
  });

  it("lets only one of two simultaneous requests take the last days", async () => {
    const id = await employee("Race");
    const results = await Promise.all([
      a.post("/leaves", request(id, monday(1), addDays(monday(1), 3))),
      a.post("/leaves", request(id, monday(4), addDays(monday(4), 3))),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await balance(id)).toMatchObject({ pending: "4.00", available: "1.00" });
  });

  it("applies signed adjustments", async () => {
    const id = await employee("Adjust");
    await a.post(`/employees/${id}/adjustments`, { category: "ANNUAL", allowance: "1.5", date: monday(0) }).expect(201);
    await a.post(`/employees/${id}/adjustments`, { category: "ANNUAL", allowance: "-0.5", date: monday(0) }).expect(201);
    await a.post(`/employees/${id}/adjustments`, { category: "ANNUAL", allowance: "0", date: monday(0) }).expect(400);
    expect(await balance(id)).toMatchObject({ adjustment: "1.00", available: "6.00" });
  });

  it("books everyone in a bulk request or no one", async () => {
    const fine = await employee("BulkOne");
    const full = await employee("BulkTwo");
    await a.post("/leaves", request(full, monday(2), addDays(monday(2), 4))).expect(201);
    const bulk = { employeeIds: [fine, full], category: "ANNUAL", fromDate: monday(5), toDate: monday(5) };
    await a.post("/leaves/bulk", bulk).expect(409);
    expect((await a.get(`/leaves?employeeId=${fine}`)).body.data).toEqual([]);
  });

  it("skips public holidays and requires a work policy to count working days", async () => {
    const calendar = (await a.get("/options")).body.data.lists.calendar[0] ?? null;
    if (!calendar) await a.post("/lists/calendar", { name: "Pakistan" }).expect(201);
    const calendarId = (await a.get("/options")).body.data.lists.calendar[0].id;
    await a.post("/holidays", { calendarId, name: "Holiday", fromDate: addDays(monday(8), 1), toDate: addDays(monday(8), 1) }).expect(201);
    const id = await employee("Holiday");
    await assignPolicies(a, id, { workPolicyId: s.workPolicyId, annualPolicyId: annual, calendarId });
    const preview = (await a.post("/leaves/preview", request(id, monday(8), addDays(monday(8), 2)))).body.data;
    expect(preview.units).toBe(2);
    await assignPolicies(a, id, { annualPolicyId: annual });
    await a.post("/leaves/preview", request(id, monday(8))).expect(409);
  });

  it("refuses switched-off types, weekends and dates outside the period", async () => {
    const id = await employee("Limits");
    await a.post("/leaves", request(id, addDays(monday(1), 5), addDays(monday(1), 6))).expect(400);
    await a.post("/leaves", request(id, "2019-01-07")).expect(409);
    await a.post("/leaves", request(id, monday(2), monday(1))).expect(400);
    await a.patch("/settings", { leaveTypes: { hr: ["CASUAL"], manager: [], employee: [] } }).expect(200);
    await a.post("/leaves", request(id, monday(1))).expect(400);
    await a.patch("/settings", { leaveTypes: { hr: ["ANNUAL", "CASUAL", "SICK", "OTHER", "TOIL"], manager: [], employee: [] } }).expect(200);
  });

  it("will not finish a period with pending requests", async () => {
    const period = (await a.get("/leave-periods")).body.data.find((p: { status: string }) => p.status === "ACTIVE");
    await a.post(`/leave-periods/${period.id}/finish`, { holidaysPosted: true, adjustmentsPosted: true }).expect(409);
    await a.del(`/leave-periods/${period.id}`).expect(409);
  });
});

describe("TOIL and overtime", () => {
  it("earns, expires and spends TOIL once", async () => {
    const id = await employee("Toil");
    await a.patch("/settings", { toilExpiryMonths: 12 }).expect(200);
    const day = monday(1);
    const toil = (await a.post("/toil", { employeeId: id, fromDate: day, toDate: day, allowance: "1" }).expect(201)).body.data.id;
    const take = request(id, monday(3), monday(3), { category: "TOIL", toilId: toil });
    await a.post("/leaves", take).expect(400); // not approved yet
    await a.post(`/toil/${toil}/approve`).expect(200);
    await a.post(`/toil/${toil}/approve`).expect(409);
    await a.post("/leaves", take).expect(201);
    await a.post("/leaves", { ...take, fromDate: monday(4), toDate: monday(4) }).expect(409);
    const row = (await a.get("/toil")).body.data.find((t: { id: string }) => t.id === toil);
    expect(row).toMatchObject({ allowance: "1.00", consumed: "1.00", status: "APPROVED" });
    expect(row.expiresOn).toBe(`${Number(day.slice(0, 4)) + 1}${day.slice(4)}`);
    await a.del(`/toil/${toil}`).expect(409);
  });

  it("keeps requested and approved overtime apart", async () => {
    const id = await employee("Overtime");
    const entry = { employeeId: id, fromDate: monday(1), toDate: monday(1), requestedHours: 2, requestedMinutes: 30 };
    const overtime = (await a.post("/overtime", entry).expect(201)).body.data.id;
    await a.post(`/overtime/${overtime}/approve`, { approvedHours: 2, approvedMinutes: 0 }).expect(200);
    const row = (await a.get("/overtime")).body.data.find((o: { id: string }) => o.id === overtime);
    expect(row).toMatchObject({ requestedMinutes: 150, approvedMinutes: 120, status: "APPROVED" });
    await a.put(`/overtime/${overtime}`, entry).expect(409);
    await a.post("/overtime", { ...entry, requestedMinutes: 20 }).expect(400);
  });
});
