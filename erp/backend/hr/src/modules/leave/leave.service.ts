import { Decimal } from "decimal.js";
import { withTenant, type Tx } from "../../../../src/database/prisma";
import type { HrLeave } from "../../../../src/generated/prisma/client";
import { audit } from "../../../../src/shared/audit";
import { AppError } from "../../../../src/shared/errors";
import type { Ctx } from "../../../../src/shared/http";
import { fullName, lockEmployee, requireEmployee } from "../../shared/employee";
import { removeFiles } from "../../shared/files";
import { deliver, notify, type Outgoing } from "../../shared/notify";
import { assertNotOwnRecord, assertNotSelf } from "../../shared/self";
import { getSettings } from "../../shared/settings";
import { addDays, addMonths, iso, today, utcDate, weekday } from "../../shared/time";
import { companyToday, holdPeriod, LIVE, openPeriod, POLICY_COLUMN, policyBalance } from "./balance.service";
import { lifetimeProblem, type PolicyRules } from "./entitlement";
import { countUnits, overlaps, type Half } from "./leave.calc";
import type { AdjustmentInput, BulkLeaveInput, LeaveInput } from "./leave.validation";

type Employee = Awaited<ReturnType<typeof requireEmployee>>;
const label = (category: string) => category === "TOIL" ? "TOIL" : category.charAt(0) + category.slice(1).toLowerCase();
const span = (l: Pick<HrLeave, "fromDate" | "toDate" | "fromHalf" | "toHalf">) =>
  ({ from: iso(l.fromDate), to: iso(l.toDate), fromHalf: l.fromHalf as Half, toHalf: l.toHalf as Half });

/** Approved TOIL entries with what is left of each. */
export async function toilBalances(tx: Tx, companyId: string, employeeId: string) {
  const entries = await tx.hrToil.findMany({
    where: { companyId, employeeId, status: "APPROVED" }, include: { leaves: { where: { status: { in: LIVE } }, select: { units: true } } }, orderBy: { fromDate: "asc" },
  });
  return entries.map((t) => {
    const consumed = t.leaves.reduce((s, l) => s.plus(l.units.toString()), new Decimal(0));
    return {
      id: t.id, fromDate: iso(t.fromDate), toDate: iso(t.toDate), allowance: new Decimal(t.allowance.toString()), consumed,
      remaining: new Decimal(t.allowance.toString()).minus(consumed), expiresOn: t.expiresOn ? iso(t.expiresOn) : null, detail: t.detail,
    };
  });
}

/** Whether a day counts against the allowance. */
async function counter(tx: Tx, companyId: string, employee: Employee, basis: string, from: string, to: string) {
  if (basis === "CALENDAR") return () => true;
  const workPolicyId = employee.hr?.workPolicyId;
  const work = workPolicyId ? await tx.hrWorkPolicy.findFirst({ where: { companyId, id: workPolicyId } }) : null;
  if (!work) throw AppError.conflict("Assign a work policy on the Policy tab first, so working days can be counted.");
  const days = work.days as { working: boolean }[];
  const holidays = employee.hr?.publicHolidayAllowed !== false && employee.hr?.calendarId
    ? await tx.hrHoliday.findMany({ where: { companyId, calendarId: employee.hr.calendarId, fromDate: { lte: utcDate(to) }, toDate: { gte: utcDate(from) } } })
    : [];
  return (day: string) => !!days[weekday(day)]?.working && !holidays.some((h) => iso(h.fromDate) <= day && day <= iso(h.toDate));
}

async function conflicts(tx: Tx, companyId: string, employee: Employee, from: string, to: string, visible?: string[]) {
  const teamId = employee.hr?.teamId;
  if (!teamId) return [];
  const rows = await tx.hrLeave.findMany({
    where: {
      companyId, status: { in: LIVE }, employeeId: { not: employee.id, ...(visible ? { in: visible } : {}) }, fromDate: { lte: utcDate(to) }, toDate: { gte: utcDate(from) },
      employee: { hr: { teamId } },
    },
    include: { employee: { select: { firstName: true, lastName: true } } }, orderBy: { fromDate: "asc" }, take: 50,
  });
  return rows.map((l) => ({ employee: fullName(l.employee), from: iso(l.fromDate), to: iso(l.toDate), status: l.status }));
}

const ADJUSTMENT_NAMES = {
  MANUAL: "Adjustment", JOINING: "Joining pro rata", TERMINATION: "Termination pro rata", SWAP: "Policy swap", CARRY_FORWARD: "Carried forward",
} as const;

/** Which side is asking: each has its own allowed leave types, and only HR books "HR only" leave. */
export type View = "hr" | "manager" | "employee";

/** Everything a request would do, without saving it. `problem` is why it cannot be saved. */
async function evaluate(tx: Tx, ctx: Ctx, employee: Employee, input: Omit<LeaveInput, "employeeId">, view: View = "hr", visible?: string[]) {
  const companyId = ctx.companyId;
  const { category, fromDate: from, toDate: to } = input;
  const settings = await getSettings(tx, companyId);
  if (!settings.leaveTypes[view].includes(category)) throw AppError.badRequest("This leave type is switched off in Global Settings.", [{ field: "category", message: "Not allowed." }]);
  const period = await tx.hrLeavePeriod.findFirst({
    where: { companyId, status: { not: "FINISHED" }, startDate: { lte: utcDate(from) }, endDate: { gte: utcDate(to) } },
  });
  if (!period) throw AppError.conflict("No open leave period covers these dates. A request cannot cross two periods.");

  let policy = null;
  if (category !== "TOIL") {
    const policyId = category === "OTHER" ? input.policyId : employee.hr?.[POLICY_COLUMN[category]];
    policy = policyId ? await tx.hrLeavePolicy.findFirst({ where: { companyId, id: policyId, category, active: true } }) : null;
    if (!policy) {
      throw AppError.badRequest(
        category === "OTHER" ? "Select which leave this is." : `Assign an active ${label(category)} leave policy on the Policy tab first.`,
        [{ field: category === "OTHER" ? "policyId" : "category", message: "No leave policy." }]);
    }
    if (view !== "hr" && policy.hrOnly) throw AppError.forbidden("Only HR can book this leave type.");
  }

  const isCounted = await counter(tx, companyId, employee, policy?.countBasis ?? "WORKING", from, to);
  const request = { from, to, fromHalf: input.fromHalf as Half, toHalf: from === to ? "FULL" as const : input.toHalf as Half };
  const units = countUnits(request, isCounted);
  if (!units) throw AppError.badRequest("There are no working days in these dates.", [{ field: "toDate", message: "No working days." }]);

  const others = await tx.hrLeave.findMany({
    where: { companyId, employeeId: employee.id, status: { in: LIVE }, fromDate: { lte: utcDate(to) }, toDate: { gte: utcDate(from) } },
  });
  const problems: string[] = [];
  if (others.some((o) => overlaps(request, span(o)))) problems.push("The employee already has leave on these dates.");

  let left: Decimal;
  const rules = (policy?.rules ?? {}) as PolicyRules;
  const warnings: string[] = [];
  if (category === "TOIL") {
    const entry = (await toilBalances(tx, companyId, employee.id)).find((t) => t.id === input.toilId);
    if (!entry) throw AppError.badRequest("Select an approved TOIL allowance.", [{ field: "toilId", message: "Select an allowance." }]);
    if (entry.expiresOn && entry.expiresOn < to) problems.push(`This TOIL allowance expires on ${entry.expiresOn}.`);
    left = entry.remaining;
  } else {
    const asOf = [await companyToday(tx, companyId), from].sort()[1]!;
    left = (await policyBalance(tx, companyId, employee, period, policy!, asOf, { request: { from, units } })).available;
    const limit = await limitProblem(tx, companyId, employee.id, policy!.id, rules, { from, units });
    if (limit) problems.push(limit);
    if (!policy!.allowDuringProbation && employee.hr?.probationEndDate && iso(employee.hr.probationEndDate) >= from) {
      problems.push("This leave is not allowed during probation.");
    }
    if (rules.minServiceMonths) {
      if (!employee.joiningDate || addMonths(iso(employee.joiningDate), rules.minServiceMonths) > from) {
        problems.push(`This leave needs ${rules.minServiceMonths} month(s) of service.`);
      }
    }
    if (rules.certificateAfterDays && units > rules.certificateAfterDays) warnings.push(`A certificate is required for more than ${rules.certificateAfterDays} day(s).`);
  }
  const exceeding = Decimal.max(0, new Decimal(units).minus(left));
  if (exceeding.gt(0)) {
    if (category === "TOIL" || !policy!.overBooking) problems.push(`Not enough quota. Days exceeding allowance: ${exceeding.toFixed(2)}`);
    else warnings.push(`Over booking by ${exceeding.toFixed(2)} day(s).`);
  }

  return {
    period, policy, units, toHalf: request.toHalf, problem: problems[0],
    preview: {
      units, available: left.toFixed(2), exceeding: exceeding.toFixed(2), problems, warnings,
      conflicts: await conflicts(tx, companyId, employee, from, to, visible),
    },
  };
}

/** Lifetime limits and repeat waits run across every period, over one policy or its whole limit group. */
async function limitProblem(tx: Tx, companyId: string, employeeId: string, policyId: string, rules: PolicyRules, request: { from: string; units: number }) {
  if (!(rules.lifetimeLimit && rules.lifetimeCount) && !rules.repeatWaitMonths) return undefined;
  const group = rules.limitScope === "Group" && rules.limitGroup
    ? (await tx.hrLeavePolicy.findMany({ where: { companyId, rules: { path: ["limitGroup"], equals: rules.limitGroup } }, select: { id: true } })).map((p) => p.id)
    : [policyId];
  const earlier = await tx.hrLeave.findMany({
    where: { companyId, employeeId, policyId: { in: group }, status: { in: LIVE } }, select: { fromDate: true, toDate: true, units: true },
  });
  return lifetimeProblem(rules, earlier.map((l) => ({ from: iso(l.fromDate), to: iso(l.toDate), units: l.units.toString() })), request);
}

async function create(tx: Tx, ctx: Ctx, employee: Employee, input: Omit<LeaveInput, "employeeId">, view: View = "hr") {
  const result = await evaluate(tx, ctx, employee, input, view);
  if (result.problem) throw AppError.conflict(`${fullName(employee)}: ${result.problem}`);
  await holdPeriod(tx, ctx.companyId, result.period.id);
  const row = await tx.hrLeave.create({
    data: {
      companyId: ctx.companyId, employeeId: employee.id, periodId: result.period.id, category: input.category,
      policyId: result.policy?.id, subType: input.subType, toilId: input.category === "TOIL" ? input.toilId : null,
      fromDate: utcDate(input.fromDate), toDate: utcDate(input.toDate), fromHalf: input.fromHalf, toHalf: result.toHalf,
      units: result.units, notes: input.notes, createdByName: ctx.user.name,
    },
  });
  await audit(tx, ctx, "Created", `leave of ${employee.code}`, `Booked ${result.units} day(s) of ${label(input.category)} leave from ${input.fromDate}`);
  return row;
}

const tellApprovers = (tx: Tx, ctx: Ctx, employee: Employee, leaveId: string, from: string, to: string) =>
  notify(tx, ctx.companyId, {
    to: { approversOf: employee.id, otherwise: "leaves.approve" }, template: "leaveRequest", key: `leave:${leaveId}:requested`,
    values: { employee_name: fullName(employee), from_date: from, to_date: to }, actorId: ctx.user.id,
  });

async function find(tx: Tx, companyId: string, id: string) {
  const row = await tx.hrLeave.findFirst({ where: { companyId, id } });
  if (!row) throw AppError.notFound("Leave not found.");
  return row;
}

const listInclude = {
  employee: { select: { code: true, firstName: true, lastName: true, departmentId: true, designationId: true, department: { select: { name: true } }, designation: { select: { name: true } }, hr: { select: { isManager: true, teamId: true, team: { select: { name: true } } } } } },
  policy: { select: { name: true } },
} as const;

export const leaveService = {
  list: (ctx: Ctx, employeeIds?: string[]) =>
    withTenant(ctx.companyId, async (tx) =>
      (await tx.hrLeave.findMany({ where: { companyId: ctx.companyId, ...(employeeIds ? { employeeId: { in: employeeIds } } : {}) }, include: listInclude, orderBy: [{ fromDate: "desc" }, { createdAt: "desc" }], take: 2000 }))
        .map(({ employee: e, policy, ...l }) => ({
          ...l, units: l.units.toString(), fromDate: iso(l.fromDate), toDate: iso(l.toDate), policy: policy?.name ?? null,
          employee: fullName(e), code: e.code, department: e.department?.name ?? "", departmentId: e.departmentId, jobTitle: e.designation?.name ?? "",
          designationId: e.designationId, team: e.hr?.team?.name ?? "", teamId: e.hr?.teamId ?? null, isManager: e.hr?.isManager ?? false,
        }))),

  preview: (ctx: Ctx, { employeeId, ...input }: LeaveInput, view: View = "hr", visible?: string[]) =>
    withTenant(ctx.companyId, async (tx) => (await evaluate(tx, ctx, await requireEmployee(tx, ctx.companyId, employeeId), input, view, visible)).preview),

  async book(ctx: Ctx, { employeeId, ...input }: LeaveInput, view: View = "hr") {
    let mail: Outgoing[] = [];
    const row = await withTenant(ctx.companyId, async (tx) => {
      const employee = await lockEmployee(tx, ctx.companyId, employeeId);
      const created = await create(tx, ctx, employee, input, view);
      mail = await tellApprovers(tx, ctx, employee, created.id, input.fromDate, input.toDate);
      return created;
    });
    await deliver(ctx.companyId, mail);
    return { id: row.id, units: row.units.toString() };
  },

  /** The same leave for several employees; all are booked or none. */
  async bulk(ctx: Ctx, { employeeIds, ...input }: BulkLeaveInput) {
    const mail: Outgoing[] = [];
    await withTenant(ctx.companyId, async (tx) => {
      // Locked in one order, so two bulk bookings cannot wait on each other.
      for (const id of [...new Set(employeeIds)].sort()) {
        const employee = await lockEmployee(tx, ctx.companyId, id);
        const created = await create(tx, ctx, employee, input);
        mail.push(...await tellApprovers(tx, ctx, employee, created.id, input.fromDate, input.toDate));
      }
    });
    await deliver(ctx.companyId, mail);
    return { booked: new Set(employeeIds).size };
  },

  /** `pendingOnly` is for someone withdrawing their own request: an approved one is HR's or a manager's to cancel. */
  async decide(ctx: Ctx, id: string, decision: "APPROVED" | "REJECTED" | "CANCELLED", pendingOnly = false) {
    let mail: Outgoing[] = [];
    await withTenant(ctx.companyId, async (tx) => {
      const companyId = ctx.companyId;
      const employee = await lockEmployee(tx, companyId, (await find(tx, companyId, id)).employeeId);
      // Read again under the lock, so a request is decided once.
      const leave = await find(tx, companyId, id);
      const from = decision === "CANCELLED" && !pendingOnly ? LIVE : ["PENDING"];
      if (!from.includes(leave.status as never)) throw AppError.conflict(`A ${leave.status.toLowerCase()} request cannot be ${decision.toLowerCase()}.`);
      // Withdrawing one's own request is fine; deciding it is not.
      if (decision !== "CANCELLED") await assertNotSelf(tx, ctx, leave.employeeId);
      // Cancelling approved leave hands the days back.
      else if (!pendingOnly && leave.status === "APPROVED") await assertNotOwnRecord(tx, ctx, leave.employeeId);
      await holdPeriod(tx, companyId, leave.periodId);
      if (decision === "APPROVED" && leave.policyId) {
        const policy = await tx.hrLeavePolicy.findFirstOrThrow({ where: { companyId, id: leave.policyId } });
        // The pending request is already counted, so below zero means the allowance has shrunk since.
        const period = await tx.hrLeavePeriod.findFirstOrThrow({ where: { companyId, id: leave.periodId } });
        const asOf = [await companyToday(tx, companyId), iso(leave.fromDate)].sort()[1]!;
        const balance = await policyBalance(tx, companyId, employee, period, policy, asOf);
        if (!policy.overBooking && balance.available.lt(0)) throw AppError.conflict("There is no longer enough allowance for this request.");
      }
      await tx.hrLeave.update({
        where: { id }, data: { status: decision, decidedByName: ctx.user.name, decidedAt: new Date() },
      });
      await audit(tx, ctx, "Action", `leave of ${employee.code}`, `${label(decision)} ${label(leave.category)} leave from ${iso(leave.fromDate)}`);
      mail = await notify(tx, companyId, {
        to: { employeeIds: [leave.employeeId] }, template: "leaveDecision", key: `leave:${id}:${decision}`, actorId: ctx.user.id,
        values: { from_date: iso(leave.fromDate), to_date: iso(leave.toDate), leave_status: decision.toLowerCase() },
      });
    });
    await deliver(ctx.companyId, mail);
  },

  remove: (ctx: Ctx, id: string) =>
    withTenant(ctx.companyId, async (tx) => {
      const leave = await find(tx, ctx.companyId, id);
      const employee = await lockEmployee(tx, ctx.companyId, leave.employeeId);
      if ((await find(tx, ctx.companyId, id)).status === "APPROVED") throw AppError.conflict("Cancel the approved leave before deleting it.");
      await removeFiles(tx, ctx.companyId, "leave", id);
      await tx.hrLeave.delete({ where: { id } });
      await audit(tx, ctx, "Deleted", `leave of ${employee.code}`, `Deleted leave from ${iso(leave.fromDate)}`);
    }),

  /** The profile's Leave tab: balances, entries, adjustments and holidays of one period. */
  summary: (ctx: Ctx, employeeId: string, periodId?: string) =>
    withTenant(ctx.companyId, async (tx) => {
      const companyId = ctx.companyId;
      const employee = await requireEmployee(tx, companyId, employeeId);
      const periods = await tx.hrLeavePeriod.findMany({ where: { companyId }, orderBy: { startDate: "desc" } });
      const period = periods.find((p) => p.id === periodId) ?? periods.find((p) => p.status === "ACTIVE") ?? periods[0];
      if (!period) return { periods: [], periodId: null, balances: [], ledger: [], toil: [], adjustments: [], holidays: [] };
      const assigned = [employee.hr?.annualPolicyId, employee.hr?.casualPolicyId, employee.hr?.sickPolicyId].filter((v): v is string => !!v);
      const policies = await tx.hrLeavePolicy.findMany({
        where: { companyId, OR: [{ id: { in: assigned } }, { category: "OTHER", active: true }] }, orderBy: { category: "asc" },
      });
      const now = today((await getSettings(tx, companyId)).timeZone);
      const adjustments = await tx.hrLeaveAdjustment.findMany({ where: { companyId, employeeId, periodId: period.id }, orderBy: [{ date: "asc" }, { createdAt: "asc" }] });
      const requests = await tx.hrLeave.findMany({ where: { companyId, employeeId, periodId: period.id, status: { in: LIVE } }, orderBy: { fromDate: "asc" } });

      const balances = [];
      const ledger: { date: string; leave: string; type: string; detail: string; days: Decimal; by: string }[] = [];
      for (const policy of policies) {
        const b = await policyBalance(tx, companyId, employee, period, policy, now);
        balances.push({
          category: policy.category, policy: policy.name, allowance: b.full.toFixed(2), prorata: b.prorata.toFixed(2), adjustment: b.adjustment.toFixed(2),
          carried: b.carried.toFixed(2), expired: b.expired.toFixed(2), expiresOn: b.expiresOn,
          approved: b.approved.toFixed(2), pending: b.pending.toFixed(2), available: b.available.toFixed(2),
        });
        // The same figures as entries in date order, so the balance can be followed line by line.
        const leave = policy.category === "OTHER" ? policy.name : label(policy.category);
        const add = (date: string, type: string, days: Decimal, detail = "", by = "") => {
          if (!days.isZero()) ledger.push({ date, leave, type, detail, days, by });
        };
        add(iso(period.startDate), "Entitlement", b.full, policy.name);
        add(employee.joiningDate ? iso(employee.joiningDate) : iso(period.startDate), "Joining pro rata (automatic)", b.prorata);
        for (const a of adjustments.filter((a) => a.category === policy.category && policy.category !== "OTHER")) {
          add(iso(a.date), ADJUSTMENT_NAMES[a.kind], new Decimal(a.allowance.toString()), a.reason ?? "", a.createdByName);
        }
        for (const l of requests.filter((l) => l.category === policy.category && (policy.category !== "OTHER" || l.policyId === policy.id))) {
          add(iso(l.fromDate), l.status === "APPROVED" ? "Leave" : "Leave (pending)", new Decimal(l.units.toString()).negated(), l.notes ?? "", l.decidedByName ?? l.createdByName);
        }
        if (b.expiresOn) add(addDays(b.expiresOn, 1), "Carried days lapsed", b.expired.negated());
      }
      const running = new Map<string, Decimal>();
      return {
        periods: periods.map((p) => ({ id: p.id, startDate: iso(p.startDate), endDate: iso(p.endDate), status: p.status })),
        periodId: period.id,
        balances,
        ledger: ledger.sort((a, b) => a.date.localeCompare(b.date)).map((entry, i) => {
          const balance = (running.get(entry.leave) ?? new Decimal(0)).plus(entry.days);
          running.set(entry.leave, balance);
          return { ...entry, id: String(i), days: entry.days.toFixed(2), balance: balance.toFixed(2) };
        }),
        toil: (await toilBalances(tx, companyId, employeeId)).map((t) => ({
          ...t, allowance: t.allowance.toFixed(2), consumed: t.consumed.toFixed(2), remaining: t.remaining.toFixed(2), expired: !!t.expiresOn && t.expiresOn < now,
        })),
        adjustments: adjustments.reverse().map((a) => ({
          id: a.id, category: a.category, kind: ADJUSTMENT_NAMES[a.kind], allowance: a.allowance.toString(), date: iso(a.date), reason: a.reason,
          balanceBefore: a.balanceBefore?.toFixed(2) ?? null, createdByName: a.createdByName,
        })),
        holidays: employee.hr?.calendarId
          ? (await tx.hrHoliday.findMany({ where: { companyId, calendarId: employee.hr.calendarId, fromDate: { gte: period.startDate, lte: period.endDate } }, orderBy: { fromDate: "asc" } }))
              .map((h) => ({ id: h.id, name: h.name, fromDate: iso(h.fromDate), toDate: iso(h.toDate) }))
          : [],
      };
    }),

  adjust: (ctx: Ctx, employeeId: string, input: AdjustmentInput) =>
    withTenant(ctx.companyId, async (tx) => {
      const companyId = ctx.companyId;
      const employee = await lockEmployee(tx, companyId, employeeId);
      await assertNotOwnRecord(tx, ctx, employeeId);
      const period = await openPeriod(tx, companyId, input.date);
      await holdPeriod(tx, companyId, period.id);
      // What was available before this entry, kept with it.
      const assigned = employee.hr?.[POLICY_COLUMN[input.category]];
      const policy = assigned ? await tx.hrLeavePolicy.findFirst({ where: { companyId, id: assigned } }) : null;
      const before = policy ? (await policyBalance(tx, companyId, employee, period, policy, await companyToday(tx, companyId))).available : null;
      await tx.hrLeaveAdjustment.create({
        data: {
          companyId, employeeId, periodId: period.id, category: input.category, allowance: input.allowance, date: utcDate(input.date),
          reason: input.reason, balanceBefore: before?.toFixed(2), createdByName: ctx.user.name,
        },
      });
      await audit(tx, ctx, "Created", `leave of ${employee.code}`, `Adjusted ${label(input.category)} leave by ${input.allowance} day(s)`);
    }),

  removeAdjustment: (ctx: Ctx, employeeId: string, id: string) =>
    withTenant(ctx.companyId, async (tx) => {
      const employee = await lockEmployee(tx, ctx.companyId, employeeId);
      const row = await tx.hrLeaveAdjustment.findFirst({ where: { companyId: ctx.companyId, employeeId, id }, include: { period: true } });
      if (!row) throw AppError.notFound();
      await assertNotOwnRecord(tx, ctx, employeeId);
      // Held, and read again, so the period cannot be finished between the check and the delete.
      await holdPeriod(tx, ctx.companyId, row.periodId);
      await tx.hrLeaveAdjustment.delete({ where: { id } });
      await audit(tx, ctx, "Deleted", `leave of ${employee.code}`, `Removed an adjustment of ${row.allowance.toString()} day(s)`);
    }),
};
