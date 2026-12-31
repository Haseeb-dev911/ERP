/**
 * Balances, the leave adjustment calculator and carry forward. The arithmetic is in entitlement.ts;
 * this reads what it needs and posts what HR confirms.
 */
import { Decimal } from "decimal.js";
import type { z } from "zod";
import { withTenant, type Tx } from "../../../../src/database/prisma";
import type { HrLeaveCategory, HrLeavePeriod } from "../../../../src/generated/prisma/client";
import { audit } from "../../../../src/shared/audit";
import { AppError } from "../../../../src/shared/errors";
import type { Ctx } from "../../../../src/shared/http";
import { fullName, lockEmployee, requireEmployee } from "../../shared/employee";
import { getSettings } from "../../shared/settings";
import { addDays, addMonths, iso, today, utcDate } from "../../shared/time";
import { balanceOf, carryOver, prorate, swapEntitlement, terms, type PolicyRules } from "./entitlement";
import type { calculationSchema, postCalculationSchema } from "./leave.validation";
import { assertNotOwnRecord } from "../../shared/self";

/** Requests that hold days: a pending one already reduces what is available. */
export const LIVE = ["PENDING", "APPROVED"] as ("PENDING" | "APPROVED")[];
export const POLICY_COLUMN = { ANNUAL: "annualPolicyId", CASUAL: "casualPolicyId", SICK: "sickPolicyId" } as const;
const ASSIGNED = ["ANNUAL", "CASUAL", "SICK"] as const;

type Employee = Awaited<ReturnType<typeof requireEmployee>>;
interface Who { id: string; joiningDate: Date | null }
interface PeriodRow { id: string; startDate: Date; endDate: Date }
interface PolicyRow { id: string; category: HrLeaveCategory; allowance: { toString(): string }; rules: unknown }

const spanOf = (p: PeriodRow) => ({ start: iso(p.startDate), end: iso(p.endDate) });
const rulesOf = (p: { rules: unknown }) => (p.rules ?? {}) as PolicyRules;
const joinedOn = (e: Who) => (e.joiningDate ? iso(e.joiningDate) : null);
const entryOf = (a: { kind: string; allowance: { toString(): string }; expiresOn: Date | null }) =>
  ({ kind: a.kind, allowance: a.allowance.toString(), expiresOn: a.expiresOn ? iso(a.expiresOn) : null });
const usedOf = (l: { fromDate: Date; units: { toString(): string }; status: string }) =>
  ({ from: iso(l.fromDate), units: l.units.toString(), status: l.status });

export const companyToday = async (tx: Tx, companyId: string) => today((await getSettings(tx, companyId)).timeZone);

/**
 * One policy's balance for one employee and period. Days taken count against the leave type, so a
 * change of policy keeps them; each "Other" policy is its own balance.
 */
export async function policyBalance(
  tx: Tx, companyId: string, employee: Who, period: PeriodRow, policy: PolicyRow, asOf: string,
  { request, without }: { request?: { from: string; units: number }; without?: "JOINING" | "TERMINATION" | "SWAP" } = {},
) {
  const key = { companyId, employeeId: employee.id, periodId: period.id, category: policy.category };
  const leaves = await tx.hrLeave.findMany({
    where: { ...key, status: { in: LIVE }, ...(policy.category === "OTHER" ? { policyId: policy.id } : {}) },
    select: { fromDate: true, units: true, status: true },
  });
  const entries = policy.category === "OTHER" ? [] : await tx.hrLeaveAdjustment.findMany({
    where: { ...key, ...(without ? { kind: { not: without } } : {}) }, select: { kind: true, allowance: true, expiresOn: true },
  });
  return balanceOf(
    { allowance: policy.allowance.toString(), rules: rulesOf(policy) }, joinedOn(employee), spanOf(period),
    entries.map(entryOf), leaves.map(usedOf), asOf, request,
  );
}

/** The period a date falls in, while it can still be changed. */
export async function openPeriod(tx: Tx, companyId: string, date: string) {
  const period = await tx.hrLeavePeriod.findFirst({
    where: { companyId, status: { not: "FINISHED" }, startDate: { lte: utcDate(date) }, endDate: { gte: utcDate(date) } },
  });
  if (!period) throw AppError.badRequest("No open leave period covers this date.", [{ field: "date", message: "Outside every open period." }]);
  return period;
}

/** Holds a period open until the transaction ends, so it cannot be finished underneath a change. */
export async function holdPeriod(tx: Tx, companyId: string, id: string) {
  const [row] = await tx.$queryRaw<{ status: string }[]>`SELECT "status"::text AS "status" FROM "hr_leave_periods" WHERE "companyId" = ${companyId}::uuid AND "id" = ${id}::uuid FOR SHARE`;
  if (!row || row.status === "FINISHED") throw AppError.conflict("The leave period is finished.");
}

/** What the calculator shows. Saves nothing. */
async function calculate(tx: Tx, companyId: string, employee: Employee, input: z.output<typeof calculationSchema>) {
  const { type, category, date } = input;
  const period = await openPeriod(tx, companyId, date);
  const assigned = employee.hr?.[POLICY_COLUMN[category]];
  const policy = assigned ? await tx.hrLeavePolicy.findFirst({ where: { companyId, id: assigned } }) : null;
  if (!policy) throw AppError.badRequest("No leave policy assigned for selected leave type.", [{ field: "category", message: "No leave policy assigned." }]);

  const rules = rulesOf(policy);
  // The calculator pro rates even where the policy does not do so by itself.
  const method: PolicyRules = {
    prorationBasis: rules.prorationBasis && rules.prorationBasis !== "None" ? rules.prorationBasis : "Monthly",
    prorationRounding: rules.prorationRounding ?? "Nearest Half",
    prorationDecimals: rules.prorationDecimals,
  };
  const span = spanOf(period);
  const joined = joinedOn(employee);
  const asOf = await companyToday(tx, companyId);
  const now = await policyBalance(tx, companyId, employee, period, policy, asOf);
  const without = await policyBalance(tx, companyId, employee, period, policy, asOf, { without: type });
  const full = terms(policy.allowance.toString(), rules, joined, span.start).allowance;

  let entitled: Decimal;
  let from: string | null = null;
  if (type === "JOINING") entitled = prorate(full, span, date, span.end, method);
  else if (type === "TERMINATION") {
    if (joined && date < joined) throw AppError.badRequest("The end date is before the joining date.", [{ field: "date", message: "Before the joining date." }]);
    entitled = prorate(full, span, joined ?? span.start, date, method);
  } else {
    const old = input.oldPolicyId ? await tx.hrLeavePolicy.findFirst({ where: { companyId, id: input.oldPolicyId, category } }) : null;
    if (!old) throw AppError.badRequest("Select the policy the employee had before.", [{ field: "oldPolicyId", message: "Select the previous policy." }]);
    from = old.name;
    const before = terms(old.allowance.toString(), rulesOf(old), joined, span.start).allowance;
    entitled = swapEntitlement(before, full, span, joined ?? span.start, date, method);
  }

  // What they have from the policy today, pro rata included, is what the new figure replaces.
  const current = without.full.plus(without.prorata);
  const adjustment = entitled.minus(current);
  return {
    period, type, category, date, policy: policy.name, previousPolicy: from,
    basis: method.prorationBasis!, rounding: method.prorationRounding!,
    allowance: current, entitlement: entitled, adjustment,
    balanceBefore: now.available, balanceAfter: without.available.plus(adjustment),
  };
}

type Calculation = Awaited<ReturnType<typeof calculate>>;
const shown = (c: Calculation, posted: { allowance: { toString(): string } } | null) => ({
  type: c.type, category: c.category, date: c.date, policy: c.policy, previousPolicy: c.previousPolicy, basis: c.basis, rounding: c.rounding,
  allowance: c.allowance.toFixed(2), newAllowance: c.entitlement.toFixed(2), adjustment: c.adjustment.toFixed(2),
  balanceBefore: c.balanceBefore.toFixed(2), balanceAfter: c.balanceAfter.toFixed(2),
  /** An entry of this kind already posted, which posting again replaces. */
  posted: posted ? new Decimal(posted.allowance.toString()).toFixed(2) : null,
});

const postedEntry = (tx: Tx, companyId: string, employeeId: string, c: Calculation) =>
  tx.hrLeaveAdjustment.findFirst({ where: { companyId, employeeId, periodId: c.period.id, category: c.category, kind: c.type } });

export const calculatorService = {
  calculate: (ctx: Ctx, employeeId: string, input: z.output<typeof calculationSchema>) =>
    withTenant(ctx.companyId, async (tx) => {
      const result = await calculate(tx, ctx.companyId, await requireEmployee(tx, ctx.companyId, employeeId), input);
      return shown(result, await postedEntry(tx, ctx.companyId, employeeId, result));
    }),

  /** Works the figures out again and posts them only if they are still the ones HR saw. */
  post: (ctx: Ctx, employeeId: string, input: z.output<typeof postCalculationSchema>) =>
    withTenant(ctx.companyId, async (tx) => {
      const companyId = ctx.companyId;
      const employee = await lockEmployee(tx, companyId, employeeId);
      await assertNotOwnRecord(tx, ctx, employeeId);
      const result = await calculate(tx, companyId, employee, input);
      await holdPeriod(tx, companyId, result.period.id);
      if (result.adjustment.toFixed(2) !== new Decimal(input.adjustment).toFixed(2)) {
        throw AppError.conflict("The figures have changed since they were calculated. Calculate again.");
      }
      const posted = await postedEntry(tx, companyId, employeeId, result);
      if (result.adjustment.isZero() && !posted) throw AppError.conflict("There is nothing to post: the allowance is already right.");
      if (posted) await tx.hrLeaveAdjustment.delete({ where: { id: posted.id } });
      if (!result.adjustment.isZero()) {
        await tx.hrLeaveAdjustment.create({
          data: {
            companyId, employeeId, periodId: result.period.id, category: result.category, kind: result.type,
            allowance: result.adjustment.toFixed(2), date: utcDate(result.date), balanceBefore: result.balanceBefore.toFixed(2),
            reason: input.reason ?? `${result.type.charAt(0) + result.type.slice(1).toLowerCase()} pro rata: allowance ${result.entitlement.toFixed(2)}`,
            createdByName: ctx.user.name,
          },
        });
      }
      await audit(tx, ctx, "Created", `leave of ${employee.code}`,
        `Posted a ${result.type.toLowerCase()} adjustment of ${result.adjustment.toFixed(2)} day(s); balance was ${result.balanceBefore.toFixed(2)}`);
    }),
};

/**
 * What finishing a period would carry into the next one. Carry forward could not be observed in
 * FastHR: unused days move up to the policy's cap, shortfalls down to the negative cap.
 */
export async function carryForwardPlan(tx: Tx, companyId: string, period: HrLeavePeriod) {
  const earlier = await tx.hrLeavePeriod.count({ where: { companyId, status: { not: "FINISHED" }, endDate: { lt: period.startDate } } });
  const next = await tx.hrLeavePeriod.findFirst({
    where: { companyId, status: { not: "FINISHED" }, startDate: { gt: period.endDate } }, orderBy: { startDate: "asc" },
  });
  const span = spanOf(period);
  // Read once for everyone, however many employees there are.
  const employees = await tx.employee.findMany({
    where: { companyId, status: "ACTIVE" }, orderBy: { code: "asc" }, include: { hr: { include: { annualPolicy: true, casualPolicy: true, sickPolicy: true } } },
  });
  const entries = await tx.hrLeaveAdjustment.findMany({ where: { companyId, periodId: period.id } });
  const leaves = await tx.hrLeave.findMany({ where: { companyId, periodId: period.id, status: { in: LIVE } } });
  const mine = <T extends { employeeId: string; category: string }>(rows: T[]) => {
    const map = new Map<string, T[]>();
    for (const row of rows) {
      const key = `${row.employeeId}:${row.category}`;
      map.set(key, [...(map.get(key) ?? []), row]);
    }
    return map;
  };
  const entriesOf = mine(entries);
  const leavesOf = mine(leaves);

  const rows = [];
  for (const employee of employees) {
    const joined = joinedOn(employee);
    if (joined && joined > span.end) continue;
    const policies = { ANNUAL: employee.hr?.annualPolicy, CASUAL: employee.hr?.casualPolicy, SICK: employee.hr?.sickPolicy };
    for (const category of ASSIGNED) {
      const policy = policies[category];
      if (!policy) continue;
      const rules = rulesOf(policy);
      if (!rules.carryForward && !rules.carryForwardNegative) continue;
      const key = `${employee.id}:${category}`;
      // As things stand the day after the period, so days that lapse on its last day are gone.
      const balance = balanceOf(
        { allowance: policy.allowance.toString(), rules }, joined, span,
        (entriesOf.get(key) ?? []).map(entryOf), (leavesOf.get(key) ?? []).map(usedOf), addDays(span.end, 1),
      );
      const carried = carryOver(balance.available, rules, terms(policy.allowance.toString(), rules, joined, span.start));
      if (carried.isZero()) continue;
      const months = rules.carryForwardExpiryMonths;
      rows.push({
        employeeId: employee.id, code: employee.code, employee: fullName(employee), category,
        closing: balance.available, carried,
        expiresOn: carried.gt(0) && months && next ? addDays(addMonths(iso(next.startDate), months), -1) : null,
      });
    }
  }
  return { earlier, next, rows };
}
