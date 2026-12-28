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
  await tx.payslipLine.deleteMany({ where: { companyId, payslip: { runId }, code: { startsWith: "S" } } });
  const entered = await tx.payslipLine.findMany({ where: { companyId, payslip: { runId }, kind: "EARNING", manual: false } });
  for (const l of entered) {
    const full = money(new Decimal(l.unit!.toString()).times(l.rate!.toString()));
    if (!full.eq(l.amount.toString())) await tx.payslipLine.update({ where: { id: l.id }, data: { amount: full.toFixed(2) } });
  }
  // One statement totals every payslip of the run. Only entered lines remain, so nothing is left for the employer or for tax.
  // MATERIALIZED matters: without fresh statistics Postgres otherwise re-runs the totals once per payslip.
  await tx.$executeRaw`
    WITH t AS MATERIALIZED (
      SELECT s."id",
        COALESCE(SUM(l."amount") FILTER (WHERE l."kind" = 'EARNING'), 0) AS earnings,
        COALESCE(SUM(l."amount") FILTER (WHERE l."kind" = 'DEDUCTION'), 0) AS deductions
      FROM "payroll_payslips" s
      LEFT JOIN "payroll_payslip_lines" l ON l."companyId" = s."companyId" AND l."payslipId" = s."id"
      WHERE s."companyId" = ${companyId}::uuid AND s."runId" = ${runId}::uuid
      GROUP BY s."id"
    )
    UPDATE "payroll_payslips" p SET
      "earnings" = t.earnings, "deductions" = t.deductions, "net" = t.earnings - t.deductions,
      "employerCost" = 0, "taxable" = 0, "incomeTax" = 0,
      "snapshot" = p."snapshot" || '{"warnings": [], "incomplete": []}'::jsonb
    FROM t
    WHERE p."companyId" = ${companyId}::uuid AND p."id" = t."id"`;
  await tx.payrollRun.update({ where: { companyId_id: { companyId, id: runId } }, data: { calculatedAt: null } });
}

/** Inputs changed: the open payroll loses its calculation and must be calculated again. */
export async function markOpenRunStale(tx: Tx, companyId: string) {
  for (const run of await tx.payrollRun.findMany({ where: { companyId, status: "OPEN" }, select: { id: true } })) {
    await clearCalculation(tx, companyId, run.id);
  }
}
