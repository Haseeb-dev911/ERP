import type { Tx } from "../../../../src/database/prisma";

export const overviewRepository = {
  employeeCounts: (tx: Tx, companyId: string) => tx.employee.groupBy({ by: ["status"], where: { companyId }, _count: true }),
  recentEmployees: (tx: Tx, companyId: string) =>
    tx.employee.findMany({ where: { companyId }, include: { department: true }, orderBy: { createdAt: "desc" }, take: 5 }),
  loans: (tx: Tx, companyId: string) =>
    tx.loan.findMany({ where: { companyId }, include: { repayments: true, employee: { select: { firstName: true, lastName: true } } }, orderBy: { reference: "desc" } }),
  advancesBetween: (tx: Tx, companyId: string, from: Date, to: Date) =>
    tx.advance.aggregate({ where: { companyId, transactionDate: { gte: from, lt: to } }, _sum: { amount: true } }),
};
