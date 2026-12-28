import Decimal from "decimal.js";
import type { Tx } from "../../../../src/database/prisma";
import { money } from "./engine";

const total = (values: { toString(): string }[]) => values.reduce<Decimal>((a, v) => a.plus(v.toString()), new Decimal(0));

export async function retotal(tx: Tx, companyId: string, payslipId: string) {
  const lines = await tx.payslipLine.findMany({ where: { companyId, payslipId } });
  const of = (kind: string) => total(lines.filter((l) => l.kind === kind).map((l) => l.amount));
  const earnings = of("EARNING");
  const deductions = of("DEDUCTION");
  await tx.payslip.update({
    where: { companyId_id: { companyId, id: payslipId } },
    data: {
      earnings: earnings.toFixed(2), deductions: deductions.toFixed(2),
      employerCost: of("EMPLOYER").toFixed(2), net: earnings.minus(deductions).toFixed(2),
    },
  });
}

/** Drops everything Calculate produced. Entered components stay, at their full (unprorated) amounts. */
export async function clearCalculation(tx: Tx, companyId: string, runId: string) {
  const slips = await tx.payslip.findMany({ where: { companyId, runId }, include: { lines: true } });
  await tx.payslipLine.deleteMany({ where: { companyId, payslipId: { in: slips.map((s) => s.id) }, code: { startsWith: "S" } } });
  for (const slip of slips) {
    for (const l of slip.lines) {
      if (l.kind !== "EARNING" || l.manual || l.code.startsWith("S")) continue;
      const full = money(new Decimal(l.unit!.toString()).times(l.rate!.toString()));
      if (!full.eq(l.amount.toString())) await tx.payslipLine.update({ where: { id: l.id }, data: { amount: full.toFixed(2) } });
    }
    await retotal(tx, companyId, slip.id);
    await tx.payslip.update({
      where: { companyId_id: { companyId, id: slip.id } },
      data: { taxable: 0, incomeTax: 0, snapshot: { ...(slip.snapshot as object), warnings: [], incomplete: [] } },
    });
  }
  await tx.payrollRun.update({ where: { companyId_id: { companyId, id: runId } }, data: { calculatedAt: null } });
}

/** Inputs changed: the open payroll loses its calculation and must be calculated again. */
export async function markOpenRunStale(tx: Tx, companyId: string) {
  for (const run of await tx.payrollRun.findMany({ where: { companyId, status: "OPEN" }, select: { id: true } })) {
    await clearCalculation(tx, companyId, run.id);
  }
}
