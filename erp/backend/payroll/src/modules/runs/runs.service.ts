import { randomUUID } from "node:crypto";
import Decimal from "decimal.js";
import type { z } from "zod";
import { withTenant, type Tx } from "../../../../src/database/prisma";
import { Prisma } from "../../../../src/generated/prisma/client";
import { audit } from "../../../../src/shared/audit";
import { AppError } from "../../../../src/shared/errors";
import type { Ctx } from "../../../../src/shared/http";
import { outstanding } from "../loans/loans.balance";
import { MINIMUM_WAGE } from "../../pakistan";
import { calculate, daysEmployed, money, monthsRemaining, taxYearOf } from "./engine";
import { missingForPayroll } from "./readiness";
import { runsRepository as repo } from "./runs.repository";
import { clearCalculation, retotal } from "./stale";
import type { addLineSchema, createRunSchema, updateLineSchema } from "./runs.validation";

const zero = new Decimal(0);
const ANOTHER_OPEN = "Another payroll is open, first approve to create new payroll.";
const total = (values: { toString(): string }[]) => values.reduce<Decimal>((a, v) => a.plus(v.toString()), zero);

function byEmployee<T extends { employeeId: string }>(rows: T[]) {
  const map = new Map<string, T[]>();
  for (const row of rows) {
    const list = map.get(row.employeeId);
    if (list) list.push(row);
    else map.set(row.employeeId, [row]);
  }
  return map;
}

async function load(tx: Tx, companyId: string, id: string) {
  const run = await repo.find(tx, companyId, id);
  if (!run) throw AppError.notFound("Payroll not found.");
  return run;
}

async function loadOpen(tx: Tx, companyId: string, id: string) {
  await repo.lock(tx, companyId, id);
  const run = await load(tx, companyId, id);
  if (run.status !== "OPEN") throw AppError.conflict("This payroll is approved. Reopen it to make changes.");
  return run;
}

async function calculateRun(tx: Tx, companyId: string, run: Awaited<ReturnType<typeof load>>) {
  const components = await repo.components(tx, companyId);
  const byCode = new Map(components.map((c) => [c.code, c]));
  const settings = (await tx.statutorySetting.findUnique({ where: { companyId } }))!;
  const slabs = await tx.taxSlab.findMany({ where: { companyId, taxYear: run.taxYear }, orderBy: { fromAmount: "asc" } });
  const schemes = await tx.socialSecurityScheme.findMany({ where: { companyId, active: true } });
  const flags = (code: string) => {
    const c = byCode.get(code)!;
    return { incomeTax: c.incomeTax, socialSecurity: c.socialSecurity, eobi: c.eobi };
  };

  const accounts = new Map((await tx.account.findMany({ where: { companyId } })).map((a) => [a.number, a.id]));

  // Everything about the employees is read once for the whole payroll, not once per payslip.
  const employeeId = { in: run.payslips.map((p) => p.employeeId) };
  const employees = new Map((await tx.employee.findMany({ where: { companyId, id: employeeId } })).map((e) => [e.id, e]));
  const leaves = new Map((await tx.leaveEntry.findMany({ where: { companyId, employeeId, month: run.month } })).map((l) => [l.employeeId, l]));
  const priorSlips = byEmployee(await tx.payslip.findMany({
    where: { companyId, employeeId, run: { taxYear: run.taxYear, status: "APPROVED", month: { lt: run.month } } },
    select: { employeeId: true, taxable: true, incomeTax: true },
  }));
  const activeLoans = byEmployee(await tx.loan.findMany({
    where: { companyId, employeeId, status: "ACTIVE", startDate: { lte: run.periodTo } },
    include: { repayments: true },
  }));
  const dueAdvances = byEmployee(await tx.advance.findMany({
    where: { companyId, employeeId, recoveredRunId: null, payrollDate: { gte: run.periodFrom, lte: run.periodTo } },
  }));
  await tx.payslipLine.deleteMany({ where: { companyId, payslipId: { in: run.payslips.map((p) => p.id) }, code: { startsWith: "S" } } });
  const systemLines: Prisma.PayslipLineCreateManyInput[] = [];

  for (const slip of run.payslips) {
    const employee = employees.get(slip.employeeId)!;
    const leave = leaves.get(employee.id);
    const prior = priorSlips.get(employee.id) ?? [];
    const openingApplies = !employee.openingTaxDate || taxYearOf(employee.openingTaxDate) === run.taxYear;
    const loans = activeLoans.get(employee.id) ?? [];
    const advances = dueAdvances.get(employee.id) ?? [];

    // Mid-month joiners and leavers are paid for calendar days; hand-edited lines are left alone.
    if (!employee.payrollStartDate) throw AppError.conflict(`Employee ${employee.code} has no payroll start date. Complete it, then calculate again.`);
    const { days, total: monthDays } = daysEmployed(run.periodFrom, run.periodTo, employee.payrollStartDate, employee.leavingDate);
    const componentLines = slip.lines.filter((l) => !l.code.startsWith("S"));
    let fullEarnings = zero;
    const amounts = new Map<string, string>();
    for (const l of componentLines) {
      let amount = new Decimal(l.amount.toString());
      if (l.kind === "EARNING" && !l.manual) {
        const full = money(new Decimal(l.unit!.toString()).times(l.rate!.toString()));
        fullEarnings = fullEarnings.plus(full);
        amount = money(full.times(days).div(monthDays));
        if (!amount.eq(l.amount.toString())) await tx.payslipLine.update({ where: { id: l.id }, data: { amount: amount.toFixed(2) } });
      } else if (l.kind === "EARNING") fullEarnings = fullEarnings.plus(amount);
      amounts.set(l.id, amount.toFixed(2));
    }

    const result = calculate({
      lines: componentLines.map((l) => {
        const c = byCode.get(l.code)!;
        return {
          kind: l.kind as "EARNING" | "DEDUCTION", amount: amounts.get(l.id)!, incomeTax: c.incomeTax,
          socialSecurity: c.socialSecurity, eobi: c.eobi, preTax: c.deductionType === "PRE_TAX", basic: c.code === "E001",
          medical: c.medicalExempt,
        };
      }),
      employee: { ...employee, lateRate: employee.lateRate.toString() },
      attendance: {
        unpaidDays: leave?.unpaidDays.toString() ?? 0,
        lateAllowed: leave?.lateAllowed ?? employee.lateAllowed,
        lateActual: leave?.lateActual ?? 0,
        daysInMonth: monthDays,
      },
      settings: {
        unpaidDayDivisor: settings.unpaidDayDivisor,
        eobiWageBase: settings.eobiWageBase.toString(), eobiEmployeeRate: settings.eobiEmployeeRate.toString(),
        eobiEmployerRate: settings.eobiEmployerRate.toString(), pfEmployeeRate: settings.pfEmployeeRate.toString(),
        pfEmployerRate: settings.pfEmployerRate.toString(),
      },
      reductions: { unpaid: flags("S008"), late: flags("S009") },
      scheme: (() => {
        const s = schemes.find((x) => x.province === employee.province);
        return s ? {
          type: s.type, employeeRate: s.employeeRate.toString(), employerRate: s.employerRate.toString(),
          wageCeiling: s.wageCeiling.toString(), employeeAmount: s.employeeAmount.toString(), employerAmount: s.employerAmount.toString(),
        } : null;
      })(),
      tax: {
        slabs: slabs.map((s) => ({
          fromAmount: s.fromAmount.toString(), toAmount: s.toAmount?.toString() ?? null,
          fixedTax: s.fixedTax.toString(), ratePercent: s.ratePercent.toString(),
        })),
        monthsRemaining: monthsRemaining(run.month),
        priorTaxable: total(prior.map((p) => p.taxable)).plus(openingApplies ? employee.openingTaxable.toString() : 0),
        priorTax: total(prior.map((p) => p.incomeTax)).plus(openingApplies ? employee.openingTax.toString() : 0),
      },
      loans: loans.map((l) => ({ id: l.id, monthly: l.monthlyDeduction.toString(), outstanding: outstanding(l) }))
        .filter((l) => l.outstanding.gt(0)),
      advances: advances.map((a) => ({ id: a.id, amount: a.amount.toString() })),
    });

    if (days < monthDays) result.warnings.push(`Earnings prorated: ${days} of ${monthDays} days.`);
    const minimum = employee.province ? MINIMUM_WAGE[employee.province] : undefined;
    if (minimum && fullEarnings.lt(minimum)) result.warnings.push(`Monthly pay is below the provincial minimum wage of ${minimum}.`);

    // Employer lines carry the expense account; the journal credits the component's payable account.
    const employerAccount: Record<string, string> = { S002: "1002", S003: "1003", S004: "1004" };
    systemLines.push(...result.lines.map((l) => ({
      companyId, payslipId: slip.id, code: l.code, name: byCode.get(l.code)!.name, kind: l.kind,
      amount: l.amount.toFixed(2), sourceId: l.sourceId, unit: l.unit, rate: l.rate?.toFixed(2),
      accountId: l.kind === "EMPLOYER" ? accounts.get(employerAccount[l.code]!) : byCode.get(l.code)!.accountId,
    })));
    await tx.payslip.update({
      where: { companyId_id: { companyId, id: slip.id } },
      data: {
        earnings: result.earnings.toFixed(2), deductions: result.deductions.toFixed(2),
        employerCost: result.employerCost.toFixed(2), net: result.net.toFixed(2),
        taxable: result.taxable.toFixed(2), incomeTax: result.incomeTax.toFixed(2),
        snapshot: { ...(slip.snapshot as object), warnings: result.warnings, incomplete: result.incomplete },
      },
    });
  }
  await tx.payslipLine.createMany({ data: systemLines });
  await tx.payrollRun.update({ where: { companyId_id: { companyId, id: run.id } }, data: { calculatedAt: new Date() } });
}

/** Reopening an earlier month would change figures later payrolls were built on. */
const reopenBlocker = (tx: Tx, companyId: string, month: Date) =>
  tx.payrollRun.findFirst({ where: { companyId, OR: [{ status: "OPEN" }, { month: { gt: month } }] }, select: { id: true } });

function summary(run: Awaited<ReturnType<typeof load>>) {
  const { payslips, ...rest } = run;
  return {
    ...rest,
    employees: payslips.length,
    earnings: total(payslips.map((p) => p.earnings)).toFixed(2),
    deductions: total(payslips.map((p) => p.deductions)).toFixed(2),
    employerCost: total(payslips.map((p) => p.employerCost)).toFixed(2),
    net: total(payslips.map((p) => p.net)).toFixed(2),
  };
}

/** Every payroll with its totals, newest first. */
export async function runSummaries(tx: Tx, companyId: string) {
  const runs = await repo.list(tx, companyId);
  const totals = new Map((await repo.totals(tx, companyId)).map((t) => [t.runId, t]));
  return runs.map((run) => {
    const t = totals.get(run.id);
    const sum = (key: "earnings" | "deductions" | "employerCost" | "net") => total([t?._sum[key] ?? zero]).toFixed(2);
    return { ...run, employees: t?._count ?? 0, earnings: sum("earnings"), deductions: sum("deductions"), employerCost: sum("employerCost"), net: sum("net") };
  });
}

export const runsService = {
  list: (ctx: Ctx) => withTenant(ctx.companyId, (tx) => runSummaries(tx, ctx.companyId)),

  get: (ctx: Ctx, id: string) =>
    withTenant(ctx.companyId, async (tx) => {
      const run = await load(tx, ctx.companyId, id);
      const canReopen = run.status === "APPROVED" && !(await reopenBlocker(tx, ctx.companyId, run.month));
      return { ...summary(run), canReopen, payslips: run.payslips };
    }),

  create: (ctx: Ctx, { month, description }: z.output<typeof createRunSchema>) =>
    // Two requests at once can both pass the check below; the unique index then stops the second.
    withTenant(ctx.companyId, async (tx) => {
      const runs = await repo.list(tx, ctx.companyId);
      if (runs.some((r) => r.status === "OPEN")) throw AppError.conflict(ANOTHER_OPEN);
      if (runs.some((r) => r.month.getTime() === month.getTime())) throw AppError.conflict("A payroll already exists for this month.", "month");
      const run = await tx.payrollRun.create({
        data: {
          companyId: ctx.companyId, month, description,
          number: runs.reduce((n, r) => Math.max(n, r.number), 0) + 1,
          periodFrom: month,
          periodTo: new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + 1, 0)),
          taxYear: taxYearOf(month),
        },
      });
      await audit(tx, ctx, "Created", `payroll ${run.number}`, "Created payroll");
      return run;
    }).catch((err: unknown) => {
      if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002")) throw err;
      throw AppError.conflict(JSON.stringify(err.meta).includes("one_open") ? ANOTHER_OPEN : "This payroll was just created. Reload the list.");
    }),

  eligible: (ctx: Ctx, id: string) =>
    withTenant(ctx.companyId, async (tx) => {
      const run = await load(tx, ctx.companyId, id);
      return repo.eligible(tx, ctx.companyId, run);
    }),

  /** Active employees left off because their payroll details are incomplete, with what is missing. */
  skipped: (ctx: Ctx, id: string) =>
    withTenant(ctx.companyId, async (tx) => {
      const run = await load(tx, ctx.companyId, id);
      return (await repo.notOnRun(tx, ctx.companyId, run))
        .map((e) => ({ id: e.id, code: e.code, name: [e.firstName, e.lastName].filter(Boolean).join(" "), missing: missingForPayroll(e) }))
        .filter((e) => e.missing.length);
    }),

  addEmployees: (ctx: Ctx, id: string, employeeIds: string[]) =>
    withTenant(ctx.companyId, async (tx) => {
      const run = await loadOpen(tx, ctx.companyId, id);
      const eligible = (await repo.eligible(tx, ctx.companyId, run)).filter((e) => employeeIds.includes(e.id));
      if (eligible.length !== new Set(employeeIds).size) throw AppError.badRequest("Some employees are not eligible for this payroll.");
      const slips = eligible.map((e) => ({ id: randomUUID(), employee: e }));
      await tx.payslip.createMany({
        data: slips.map(({ id: slipId, employee: e }) => ({
          id: slipId, companyId: ctx.companyId, runId: id, employeeId: e.id,
          snapshot: {
            code: e.code, name: [e.firstName, e.lastName].filter(Boolean).join(" "), department: e.department.name,
            departmentId: e.departmentId, designation: e.designation.name, cnic: e.cnic,
            joiningDate: e.joiningDate.toISOString().slice(0, 10), paymentMethod: e.paymentMethod,
            netSalaryAccountId: e.netSalaryAccountId, warnings: [],
          },
        })),
      });
      await tx.payslipLine.createMany({
        data: slips.flatMap(({ id: slipId, employee }) => employee.components.map((c) => ({
          companyId: ctx.companyId, payslipId: slipId, code: c.component.code, name: c.component.name,
          kind: c.component.kind as "EARNING" | "DEDUCTION", accountId: c.component.accountId,
          unit: c.unit, rate: c.rate, amount: money(new Decimal(c.unit.toString()).times(c.rate.toString())).toFixed(2),
        }))),
      });
      // Also totals the new payslips.
      await clearCalculation(tx, ctx.companyId, id);
      await audit(tx, ctx, "Action", `payroll ${run.number}`, `Added ${eligible.length} employee(s)`);
    }),

  removeEmployee: (ctx: Ctx, id: string, payslipId: string) =>
    withTenant(ctx.companyId, async (tx) => {
      const run = await loadOpen(tx, ctx.companyId, id);
      if (!run.payslips.some((p) => p.id === payslipId)) throw AppError.notFound();
      await tx.payslip.delete({ where: { companyId_id: { companyId: ctx.companyId, id: payslipId } } });
      await audit(tx, ctx, "Action", `payroll ${run.number}`, "Removed an employee");
    }),

  addLine: (ctx: Ctx, id: string, payslipId: string, input: z.output<typeof addLineSchema>) =>
    withTenant(ctx.companyId, async (tx) => {
      const run = await loadOpen(tx, ctx.companyId, id);
      const slip = run.payslips.find((p) => p.id === payslipId);
      if (!slip) throw AppError.notFound();
      const c = await tx.component.findFirst({ where: { companyId: ctx.companyId, id: input.componentId, active: true } });
      if (!c || c.kind === "SYSTEM") throw AppError.badRequest("Invalid component.");
      if (slip.lines.some((l) => l.code === c.code)) throw AppError.conflict("This component is already on the payslip.");
      await tx.payslipLine.create({
        data: {
          companyId: ctx.companyId, payslipId, code: c.code, name: c.name, kind: c.kind, accountId: c.accountId, manual: true,
          unit: input.unit, rate: input.rate, amount: money(new Decimal(input.unit).times(input.rate)).toFixed(2),
        },
      });
      await clearCalculation(tx, ctx.companyId, id);
      await audit(tx, ctx, "Action", `payroll ${run.number}`, `Added component ${c.code}`);
    }),

  updateLine: (ctx: Ctx, id: string, lineId: string, input: z.output<typeof updateLineSchema>) =>
    withTenant(ctx.companyId, async (tx) => {
      const run = await loadOpen(tx, ctx.companyId, id);
      const line = run.payslips.flatMap((p) => p.lines).find((l) => l.id === lineId);
      if (!line) throw AppError.notFound();
      if (line.code.startsWith("S")) throw AppError.badRequest("Calculated deductions cannot be edited. Remove it or recalculate.");
      await tx.payslipLine.update({
        where: { id: lineId },
        data: { ...input, manual: true, amount: money(new Decimal(input.unit).times(input.rate)).toFixed(2) },
      });
      await clearCalculation(tx, ctx.companyId, id);
      await audit(tx, ctx, "Action", `payroll ${run.number}`, `Changed component ${line.code}`);
    }),

  removeLine: (ctx: Ctx, id: string, lineId: string) =>
    withTenant(ctx.companyId, async (tx) => {
      const run = await loadOpen(tx, ctx.companyId, id);
      const line = run.payslips.flatMap((p) => p.lines).find((l) => l.id === lineId);
      if (!line) throw AppError.notFound();
      if (line.code === "E001") throw AppError.badRequest("Basic Salary cannot be removed.");
      await tx.payslipLine.delete({ where: { id: lineId } });
      // Removing a calculated line is a deliberate override; recalculating would restore it.
      if (line.code.startsWith("S")) await retotal(tx, ctx.companyId, line.payslipId);
      else await clearCalculation(tx, ctx.companyId, id);
      await audit(tx, ctx, "Action", `payroll ${run.number}`, `Removed ${line.code}`);
    }),

  calculate: (ctx: Ctx, id: string) =>
    withTenant(ctx.companyId, async (tx) => {
      const run = await loadOpen(tx, ctx.companyId, id);
      if (!run.payslips.length) throw AppError.badRequest("Add employees first.");
      await calculateRun(tx, ctx.companyId, run);
      await audit(tx, ctx, "Action", `payroll ${run.number}`, "Calculated payroll deductions");
    }),

  removeCalculation: (ctx: Ctx, id: string) =>
    withTenant(ctx.companyId, async (tx) => {
      const run = await loadOpen(tx, ctx.companyId, id);
      if (!run.calculatedAt) throw AppError.conflict("This payroll has not been calculated.");
      await clearCalculation(tx, ctx.companyId, id);
      await audit(tx, ctx, "Action", `payroll ${run.number}`, "Removed calculated deductions");
    }),

  approve: (ctx: Ctx, id: string) =>
    withTenant(ctx.companyId, async (tx) => {
      const run = await loadOpen(tx, ctx.companyId, id);
      // Deliberately stricter than the original product, which approves a payroll with no employees.
      if (!run.payslips.length) throw AppError.conflict("Add employees before approving the payroll.");
      if (!run.calculatedAt) throw AppError.conflict("Calculate the payroll before approving it.");
      const named = (slips: typeof run.payslips) => {
        const names = slips.map((p) => (p.snapshot as { name: string }).name);
        return `${names.slice(0, 5).join(", ")}${names.length > 5 ? ` and ${names.length - 5} more` : ""}`;
      };
      const negative = run.payslips.filter((p) => new Decimal(p.net.toString()).lt(0));
      if (negative.length) throw AppError.conflict(`Net salary is negative for ${named(negative)}.`);
      const incomplete = run.payslips.filter((p) => (p.snapshot as { incomplete?: string[] }).incomplete?.length);
      if (incomplete.length) {
        const reasons = [...new Set(incomplete.flatMap((p) => (p.snapshot as { incomplete: string[] }).incomplete))];
        throw AppError.conflict(`The calculation is incomplete for ${named(incomplete)}: ${reasons.join(" ")}`);
      }
      const loanIds = new Set<string>();
      for (const slip of run.payslips) {
        for (const line of slip.lines) {
          if (!line.sourceId) continue;
          if (line.code === "S006") {
            const loan = await tx.loan.findFirst({ where: { companyId: ctx.companyId, id: line.sourceId }, include: { repayments: true } });
            if (!loan || outstanding(loan).lt(line.amount.toString())) throw AppError.conflict("A loan balance changed. Recalculate the payroll.");
            await tx.loanRepayment.create({ data: { companyId: ctx.companyId, loanId: loan.id, date: run.periodTo, amount: line.amount, runId: id } });
            loanIds.add(loan.id);
          }
          if (line.code === "S005") {
            const claimed = await tx.advance.updateMany({ where: { companyId: ctx.companyId, id: line.sourceId, recoveredRunId: null }, data: { recoveredRunId: id } });
            if (claimed.count !== 1) throw AppError.conflict("An advance changed. Recalculate the payroll.");
          }
        }
      }
      for (const loanId of loanIds) {
        const loan = (await tx.loan.findFirst({ where: { companyId: ctx.companyId, id: loanId }, include: { repayments: true } }))!;
        if (outstanding(loan).lte(0)) await tx.loan.update({ where: { companyId_id: { companyId: ctx.companyId, id: loanId } }, data: { status: "CLOSED" } });
      }
      await tx.payrollRun.update({ where: { companyId_id: { companyId: ctx.companyId, id } }, data: { status: "APPROVED", approvedAt: new Date() } });
      await audit(tx, ctx, "Action", `payroll ${run.number}`, "Approved payroll");
    }),

  reopen: (ctx: Ctx, id: string) =>
    withTenant(ctx.companyId, async (tx) => {
      await repo.lock(tx, ctx.companyId, id);
      const run = await load(tx, ctx.companyId, id);
      if (run.status !== "APPROVED") throw AppError.conflict("Only an approved payroll can be reopened.");
      if (await reopenBlocker(tx, ctx.companyId, run.month)) throw AppError.conflict("Only the latest payroll can be reopened, and no other payroll may be open.");
      const repayments = await tx.loanRepayment.findMany({ where: { companyId: ctx.companyId, runId: id } });
      // Only loans this money had paid off become active again; one closed by hand stays closed.
      const paidOff = (await tx.loan.findMany({
        where: { companyId: ctx.companyId, id: { in: repayments.map((r) => r.loanId) } }, include: { repayments: true },
      })).filter((l) => outstanding(l).lte(0)).map((l) => l.id);
      await tx.loanRepayment.deleteMany({ where: { companyId: ctx.companyId, runId: id } });
      await tx.loan.updateMany({ where: { companyId: ctx.companyId, id: { in: paidOff } }, data: { status: "ACTIVE" } });
      await tx.advance.updateMany({ where: { companyId: ctx.companyId, recoveredRunId: id }, data: { recoveredRunId: null } });
      await tx.payrollRun.update({ where: { companyId_id: { companyId: ctx.companyId, id } }, data: { status: "OPEN", approvedAt: null } });
      await audit(tx, ctx, "Action", `payroll ${run.number}`, "Reopened payroll");
    }),

  remove: (ctx: Ctx, id: string) =>
    withTenant(ctx.companyId, async (tx) => {
      const run = await loadOpen(tx, ctx.companyId, id);
      await tx.payrollRun.delete({ where: { companyId_id: { companyId: ctx.companyId, id } } });
      await audit(tx, ctx, "Deleted", `payroll ${run.number}`, "Deleted payroll");
    }),

  /** Double-entry journal of an approved payroll as CSV. */
  journal: (ctx: Ctx, id: string) =>
    withTenant(ctx.companyId, async (tx) => {
      const run = await load(tx, ctx.companyId, id);
      if (run.status !== "APPROVED") throw AppError.conflict("Approve the payroll before exporting its journal.");
      const accounts = new Map((await tx.account.findMany({ where: { companyId: ctx.companyId } })).map((a) => [a.id, a]));
      const payable = new Map((await repo.components(tx, ctx.companyId)).map((c) => [c.code, c.accountId]));
      const totals = new Map<string, { debit: Decimal; credit: Decimal }>();
      const post = (accountId: string | null | undefined, side: "debit" | "credit", amount: { toString(): string }) => {
        if (!accountId) throw AppError.conflict("A component has no nominal account.");
        const row = totals.get(accountId) ?? { debit: zero, credit: zero };
        row[side] = row[side].plus(amount.toString());
        totals.set(accountId, row);
      };
      for (const slip of run.payslips) {
        for (const l of slip.lines) {
          if (l.kind === "EARNING") post(l.accountId, "debit", l.amount);
          else if (l.kind === "DEDUCTION") post(l.accountId, "credit", l.amount);
          else { post(l.accountId, "debit", l.amount); post(payable.get(l.code), "credit", l.amount); }
        }
        post((slip.snapshot as { netSalaryAccountId: string }).netSalaryAccountId, "credit", slip.net);
      }
      await audit(tx, ctx, "Action", `payroll ${run.number}`, "Exported journal");
      const safe = (s: string) => `"${(/^[=+\-@]/.test(s) ? "'" + s : s).replaceAll('"', '""')}"`;
      const rows = [...totals].map(([accountId, t]) => ({ a: accounts.get(accountId)!, t }))
        .sort((x, y) => x.a.number.localeCompare(y.a.number))
        .map(({ a, t }) => [a.number, safe(a.name), t.debit.toFixed(2), t.credit.toFixed(2)].join(","));
      return ["Account,Name,Debit,Credit", ...rows].join("\r\n");
    }),
};
