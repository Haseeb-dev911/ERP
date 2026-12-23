import type { Tx } from "../../../../src/database/prisma";
import type { Prisma } from "../../../../src/generated/prisma/client";

const include = { employee: { select: { code: true, firstName: true, lastName: true } }, repayments: { orderBy: { date: "asc" } } } satisfies Prisma.LoanInclude;

export const loansRepository = {
  list: (tx: Tx, companyId: string) => tx.loan.findMany({ where: { companyId }, include, orderBy: { reference: "asc" } }),
  find: (tx: Tx, companyId: string, id: string) => tx.loan.findFirst({ where: { companyId, id }, include }),
  references: async (tx: Tx, companyId: string) =>
    (await tx.loan.findMany({ where: { companyId }, select: { reference: true } })).map((r) => r.reference),
  create: (tx: Tx, data: Prisma.LoanUncheckedCreateInput) => tx.loan.create({ data }),
  setStatus: (tx: Tx, companyId: string, id: string, status: "ACTIVE" | "CLOSED") =>
    tx.loan.update({ where: { companyId_id: { companyId, id } }, data: { status } }),
  addRepayment: (tx: Tx, data: Prisma.LoanRepaymentUncheckedCreateInput) => tx.loanRepayment.create({ data }),
  remove: (tx: Tx, companyId: string, id: string) => tx.loan.delete({ where: { companyId_id: { companyId, id } } }),
};
