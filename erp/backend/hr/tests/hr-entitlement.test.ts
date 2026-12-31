import { Decimal } from "decimal.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { balanceOf, carryOver, lifetimeProblem, prorate, round, serviceYear, swapEntitlement, terms } from "../src/modules/leave/entitlement";
import { addDays, addMonths, weekStart } from "../src/shared/time";
import { addEmployee, assignPolicies, cleanUp, leavePolicy, setup, signUpHr, start, type Hr, type Setup } from "./helpers";

const YEAR = { start: "2026-01-01", end: "2026-12-31" };
const monthly = { prorationBasis: "Monthly", prorationRounding: "Nearest Half" } as const;

describe("pro rata, against the figures FastHR's calculator gave", () => {
  it.each([
    ["01-01", 20], ["01-02", 20], ["01-31", 18.5], ["02-01", 18.5], ["02-15", 17.5], ["03-01", 17], ["04-01", 15], ["06-15", 11], ["06-16", 11],
    ["07-01", 10], ["07-02", 10], ["10-01", 5], ["11-01", 3.5], ["11-30", 2], ["12-01", 2], ["12-02", 2], ["12-15", 1], ["12-16", 1], ["12-31", 0.5],
  ])("gives someone joining on %s %s of 20 days", (date, days) => {
    expect(prorate(20, YEAR, `2026-${date}`, YEAR.end, monthly).toNumber()).toBe(days);
  });

  it.each([["03-31", 5], ["05-01", 7], ["12-15", 19.5], ["02-10", 2.5], ["01-01", 0.5]])("gives someone leaving on %s %s days", (date, days) => {
    expect(prorate(20, YEAR, YEAR.start, `2026-${date}`, monthly).toNumber()).toBe(days);
  });

  it.each([[20, 12, "07-01", 16], [12, 20, "07-01", 16.5], [10, 30, "03-15", 26], [10, 30, "12-31", 10.5], [14, 21, "05-01", 19], [365, 0, "03-01", 59]])(
    "gives %s days swapped for %s on %s as %s", (before, after, date, days) => {
      expect(swapEntitlement(before, after, YEAR, YEAR.start, `2026-${date}`, monthly).toNumber()).toBe(days);
    });

  it("rounds as the policy says", () => {
    expect([round(10.2).toNumber(), round(10.0000000000002).toNumber()]).toEqual([10.5, 10]);
    expect([round(10.2, "Up").toNumber(), round(10.8, "Down").toNumber(), round(10.256, "Decimals", 1).toNumber(), round(10.256, "None").toNumber()]).toEqual([11, 10, 10.3, 10.26]);
    expect(prorate(14, YEAR, "2026-07-01", YEAR.end, { prorationBasis: "Daily", prorationRounding: "Decimals", prorationDecimals: 2 }).toNumber()).toBe(7.06);
    // A leave year that does not start on the 1st counts its own months.
    expect(prorate(12, { start: "2026-04-15", end: "2027-04-14" }, "2026-10-15", "2027-04-14", monthly).toNumber()).toBe(6);
  });
});

describe("progressive years, carry forward and limits", () => {
  const rules = { progressive: true, years: [{ allowance: "10", carryForward: "3" }, { allowance: "14", carryForward: "5", negativeCarryForward: "2" }] };

  it("takes the row of the completed years of service, the last row after that", () => {
    expect(["2026-01-02", "2025-01-01", "2024-06-01", "2019-01-01"].map((joined) => serviceYear(joined, "2026-01-01"))).toEqual([1, 2, 2, 8]);
    expect(terms(20, rules, "2025-06-01", "2026-01-01").allowance.toNumber()).toBe(10);
    expect(terms(20, rules, "2019-01-01", "2026-01-01").allowance.toNumber()).toBe(14);
    expect(terms(20, {}, "2019-01-01", "2026-01-01").allowance.toNumber()).toBe(20);
  });

  it("carries unused days up to the cap and shortfalls down to theirs", () => {
    const on = { carryForward: true, carryForwardNegative: true };
    const limits = { allowance: new Decimal(14), carryForwardLimit: "5", negativeCarryForwardLimit: "2" };
    expect([8, 3, -1.5, -6].map((closing) => carryOver(new Decimal(closing), on, limits).toNumber())).toEqual([5, 3, -1.5, -2]);
    expect(carryOver(new Decimal(8), {}, limits).toNumber()).toBe(0);
    expect(carryOver(new Decimal(-3), { carryForward: true }, limits).toNumber()).toBe(0);
    expect(carryOver(new Decimal(8), on, { ...limits, carryForwardLimit: "" }).toNumber()).toBe(8);
  });

  it("uses carried days first and lets only the rest lapse", () => {
    const entries = [{ kind: "CARRY_FORWARD", allowance: "5", expiresOn: "2026-03-31" }];
    const used = [{ from: "2026-02-02", units: "2", status: "APPROVED" }];
    const balance = (asOf: string, request?: { from: string; units: number }) => balanceOf({ allowance: 20, rules: {} }, null, YEAR, entries, used, asOf, request);
    expect(balance("2026-03-31").available.toNumber()).toBe(23);
    expect(balance("2026-04-01")).toMatchObject({ expired: new Decimal(3), available: new Decimal(20) });
    // A request dated before the expiry may still use what it needs.
    expect(balance("2026-05-01", { from: "2026-03-02", units: 3 }).available.toNumber()).toBe(23);
  });

  it("enforces a lifetime limit and a repeat wait", () => {
    const earlier = [{ from: "2026-02-02", to: "2026-02-06", units: "5" }];
    expect(lifetimeProblem({ lifetimeLimit: true, lifetimeCount: 1 }, earlier, { from: "2026-09-07", units: 1 })).toContain("1 request(s)");
    expect(lifetimeProblem({ lifetimeLimit: true, lifetimeCount: 7, lifetimeUnit: "Days" }, earlier, { from: "2026-09-07", units: 3 })).toContain("7 day(s)");
    expect(lifetimeProblem({ lifetimeLimit: true, lifetimeCount: 8, lifetimeUnit: "Days" }, earlier, { from: "2026-09-07", units: 3 })).toBeUndefined();
    expect(lifetimeProblem({ repeatWaitMonths: 12 }, earlier, { from: "2027-02-01", units: 1 })).toContain("2027-02-02");
    expect(lifetimeProblem({ repeatWaitMonths: 12 }, earlier, { from: "2027-02-02", units: 1 })).toBeUndefined();
    expect(lifetimeProblem({ repeatWaitMonths: 12, repeatWaitBasis: "To Date" }, earlier, { from: "2027-02-02", units: 1 })).toContain("2027-02-06");
  });
});

describe("balances through the API", () => {
  let a: Hr;
  let s: Setup;
  let period: { id: string; startDate: string; endDate: string };
  let prorated: string;
  let plain: string;
  const on = (day: string) => `${period.startDate.slice(0, 4)}-${day}`;
  /** A Monday a few weeks into the period. */
  const monday = (n: number) => addDays(weekStart(addDays(period.startDate, 6)), n * 7);

  const periodsOf = async (c: Hr) => (await c.get("/leave-periods").expect(200)).body.data as { id: string; status: string; startDate: string; endDate: string }[];
  const balance = async (c: Hr, id: string, category = "ANNUAL", periodId = "") =>
    (await c.get(`/employees/${id}/leave${periodId ? `?periodId=${periodId}` : ""}`).expect(200)).body.data.balances.find((b: { category: string }) => b.category === category);
  async function employee(c: Hr, setupOf: Setup, name: string, policy: string, joiningDate = "2020-01-01") {
    const id = await addEmployee(c, setupOf, name, { joiningDate });
    await assignPolicies(c, id, { workPolicyId: setupOf.workPolicyId, annualPolicyId: policy });
    return id;
  }
  const policy = async (c: Hr, over: object) => (await c.post("/leave-policies", leavePolicy(over)).expect(201)).body.data.id as string;

  beforeAll(async () => {
    await start();
    a = await signUpHr();
    s = await setup(a);
    period = (await periodsOf(a)).find((p) => p.status === "ACTIVE")!;
    prorated = await policy(a, { name: "Pro rata 20", policyCode: "PR20", allowance: "20", prorated: true, prorationBasis: "Monthly", prorationRounding: "Nearest Half" });
    plain = await policy(a, { name: "Plain 20", policyCode: "PL20", allowance: "20" });
  });
  afterAll(cleanUp);

  it("gives a joiner their share as soon as the policy is assigned", async () => {
    const id = await employee(a, s, "Joiner", prorated, on("07-01"));
    expect(await balance(a, id)).toMatchObject({ allowance: "20.00", prorata: "-10.00", available: "10.00" });
    const { ledger } = (await a.get(`/employees/${id}/leave`).expect(200)).body.data;
    expect(ledger.map((l: { type: string; balance: string }) => [l.type, l.balance])).toEqual([["Entitlement", "20.00"], ["Joining pro rata (automatic)", "10.00"]]);
    // More than the share is refused.
    const long = { employeeId: id, category: "ANNUAL", fromDate: monday(30), toDate: addDays(monday(30), 18) };
    expect((await a.post("/leaves", long).expect(409)).body.message).toContain("exceeding allowance: 5.00");
    // A joiner already given their share has nothing more to post.
    const calculation = { type: "JOINING", category: "ANNUAL", date: on("07-01") };
    expect((await a.post(`/employees/${id}/adjustments/calculate`, calculation).expect(200)).body.data).toMatchObject({ newAllowance: "10.00", adjustment: "0.00" });
    await a.post(`/employees/${id}/adjustments/post`, { ...calculation, adjustment: "0.00" }).expect(409);
  });

  it("posts a calculated adjustment only when asked, once, and only as shown", async () => {
    const id = await employee(a, s, "Leaver", plain);
    const calculation = { type: "TERMINATION", category: "ANNUAL", date: on("03-31") };
    const shown = (await a.post(`/employees/${id}/adjustments/calculate`, calculation).expect(200)).body.data;
    expect(shown).toMatchObject({ allowance: "20.00", newAllowance: "5.00", adjustment: "-15.00", balanceBefore: "20.00", balanceAfter: "5.00", posted: null });
    expect(await balance(a, id)).toMatchObject({ available: "20.00" });

    await a.post(`/employees/${id}/adjustments/post`, { ...calculation, adjustment: "-14.00" }).expect(409);
    await a.post(`/employees/${id}/adjustments/post`, { ...calculation, adjustment: "-15.00" }).expect(201);
    expect(await balance(a, id)).toMatchObject({ adjustment: "-15.00", available: "5.00" });
    // A later end date replaces the entry instead of adding to it.
    const later = { ...calculation, date: on("05-01") };
    expect((await a.post(`/employees/${id}/adjustments/calculate`, later).expect(200)).body.data).toMatchObject({ adjustment: "-13.00", posted: "-15.00", balanceAfter: "7.00" });
    await a.post(`/employees/${id}/adjustments/post`, { ...later, adjustment: "-13.00" }).expect(201);
    const { adjustments } = (await a.get(`/employees/${id}/leave`).expect(200)).body.data;
    expect(adjustments).toMatchObject([{ allowance: "-13", balanceBefore: "5.00", createdByName: expect.any(String) }]);
  });

  it("works out a swap of policies from the one held before", async () => {
    const twelve = await policy(a, { name: "Plain 12", policyCode: "PL12", allowance: "12" });
    const id = await employee(a, s, "Swapper", twelve);
    const swap = { type: "SWAP", category: "ANNUAL", date: on("07-01"), oldPolicyId: plain };
    await a.post(`/employees/${id}/adjustments/calculate`, { ...swap, oldPolicyId: undefined }).expect(400);
    const shown = (await a.post(`/employees/${id}/adjustments/calculate`, swap).expect(200)).body.data;
    expect(shown).toMatchObject({ allowance: "12.00", newAllowance: "16.00", adjustment: "4.00" });
    await a.post(`/employees/${id}/adjustments/post`, { ...swap, adjustment: "4.00" }).expect(201);
    expect(await balance(a, id)).toMatchObject({ available: "16.00" });
    await a.post(`/employees/${id}/adjustments/calculate`, { ...swap, category: "SICK" }).expect(400);
  });

  it("applies progressive years of service", async () => {
    const id = await policy(a, {
      name: "Progressive", policyCode: "PRG", allowance: "10", progressive: true, years: [{ allowance: "10" }, { allowance: "14" }, { allowance: "18" }],
    });
    const senior = await employee(a, s, "Senior", id, addMonths(period.startDate, -18));
    const junior = await employee(a, s, "Junior", id, addMonths(period.startDate, -6));
    expect((await balance(a, senior)).available).toBe("14.00");
    expect((await balance(a, junior)).available).toBe("10.00");
    await a.post("/leave-policies", leavePolicy({ name: "No rows", policyCode: "NR", progressive: true })).expect(400);
  });

  it("limits how often a leave can be taken, across a limit group", async () => {
    const hajj = await policy(a, {
      category: "OTHER", name: "Hajj", policyCode: "HJ", allowance: "30", lifetimeLimit: true, lifetimeCount: 1, lifetimeUnit: "Requests", limitScope: "Group", limitGroup: "Pilgrimage",
    });
    const umrah = await policy(a, {
      category: "OTHER", name: "Umrah", policyCode: "UM", allowance: "15", lifetimeLimit: true, lifetimeCount: 1, lifetimeUnit: "Requests", limitScope: "Group", limitGroup: "Pilgrimage",
    });
    const id = await employee(a, s, "Pilgrim", plain);
    const other = { employeeId: id, category: "OTHER", fromDate: monday(10), toDate: monday(10) };
    const first = (await a.post("/leaves", { ...other, policyId: hajj }).expect(201)).body.data.id;
    const next = { ...other, policyId: umrah, fromDate: monday(20), toDate: monday(20) };
    expect((await a.post("/leaves", next).expect(409)).body.message).toContain("limited to 1 request");
    // A cancelled request no longer counts.
    await a.post(`/leaves/${first}/cancel`).expect(200);
    await a.post("/leaves", next).expect(201);
  });

  it("previews carried days, posts them once into the next period and lets them lapse", async () => {
    const owner = await signUpHr();
    const mine = await setup(owner);
    const carrying = await policy(owner, {
      name: "Carries", policyCode: "CF", allowance: "20", carryForward: true, carryForwardLimit: "8", carryForwardExpiryMonths: 3,
    });
    const id = await employee(owner, mine, "Saver", carrying);
    const current = (await periodsOf(owner)).find((p) => p.status === "ACTIVE")!;
    const finish = { holidaysPosted: true, adjustmentsPosted: true };
    // Nowhere to put them yet.
    await owner.post(`/leave-periods/${current.id}/finish`, { ...finish, carryForwardConfirmed: true }).expect(409);
    const nextStart = addMonths(current.startDate, 12);
    await owner.post("/leave-periods", { startDate: nextStart }).expect(201);
    const plan = (await owner.get(`/leave-periods/${current.id}/carry-forward`).expect(200)).body.data;
    const expiresOn = addDays(addMonths(nextStart, 3), -1);
    expect(plan.rows).toMatchObject([{ employeeId: id, category: "ANNUAL", closing: "20.00", carried: "8.00", expiresOn }]);
    await owner.post(`/leave-periods/${current.id}/finish`, finish).expect(409);
    await owner.post(`/leave-periods/${current.id}/finish`, { ...finish, carryForwardConfirmed: true }).expect(200);
    await owner.post(`/leave-periods/${current.id}/finish`, { ...finish, carryForwardConfirmed: true }).expect(409);

    const next = (await periodsOf(owner)).find((p) => p.startDate === nextStart)!;
    const carried = await balance(owner, id, "ANNUAL", next.id);
    // Before the next period starts nothing has lapsed.
    expect(carried).toMatchObject({ allowance: "20.00", carried: "8.00", expired: "0.00", available: "28.00", expiresOn });
    // Leave after the expiry cannot use the carried days.
    const after = weekStart(addDays(expiresOn, 14));
    expect((await owner.post("/leaves/preview", { employeeId: id, category: "ANNUAL", fromDate: after, toDate: after }).expect(200)).body.data.available).toBe("20.00");
  });
});
