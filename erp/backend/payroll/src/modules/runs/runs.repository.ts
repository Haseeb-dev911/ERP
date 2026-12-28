import type { Tx } from "../../../../src/database/prisma";

export const runsRepository = {
  list: (tx: Tx, companyId: string) => tx.payrollRun.findMany({ where: { companyId }, orderBy: { month: "desc" } }),
  /** Summed in the database, so the list never loads the payslips themselves. */
  totals: (tx: Tx, companyId: string) =>
    tx.payslip.groupBy({ by: ["runId"], where: { companyId }, _count: true, _sum: { earnings: true, deductions: true, employerCost: true, net: true } }),
  find: (tx: Tx, companyId: string, id: string) =>
    tx.payrollRun.findFirst({
      where: { companyId, id },
      include: { payslips: { include: { lines: { orderBy: [{ kind: "asc" }, { code: "asc" }] } }, orderBy: { employee: { code: "asc" } } } },
    }),
  /** Serialises concurrent calculate/approve/reopen on the same payroll. */
  lock: (tx: Tx, companyId: string, id: string) =>
    tx.$queryRaw`SELECT "id" FROM "payroll_runs" WHERE "companyId" = ${companyId}::uuid AND "id" = ${id}::uuid FOR UPDATE`,
  components: (tx: Tx, companyId: string) => tx.component.findMany({ where: { companyId } }),
  eligible: (tx: Tx, companyId: string, run: { id: string; periodFrom: Date; periodTo: Date }) =>
    tx.employee.findMany({
      where: {
        companyId,
        status: "ACTIVE",
        payrollStartDate: { lte: run.periodTo },
        OR: [{ leavingDate: null }, { leavingDate: { gte: run.periodFrom } }],
        payslips: { none: { runId: run.id } },
      },
      include: { department: true, designation: true, components: { include: { component: true } } },
      orderBy: { code: "asc" },
    }),
};
