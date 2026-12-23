import type { Tx } from "../../../../src/database/prisma";
import type { Prisma } from "../../../../src/generated/prisma/client";

export const leavesRepository = {
  list: (tx: Tx, companyId: string) =>
    tx.leaveEntry.findMany({
      where: { companyId },
      include: { employee: { select: { code: true, firstName: true, lastName: true, department: true, designation: true } } },
      orderBy: [{ month: "desc" }, { recordDate: "desc" }],
    }),
  runForMonth: (tx: Tx, companyId: string, month: Date) => tx.payrollRun.findFirst({ where: { companyId, month } }),
  createMany: (tx: Tx, data: Prisma.LeaveEntryCreateManyInput[]) => tx.leaveEntry.createMany({ data }),
  find: (tx: Tx, companyId: string, id: string) => tx.leaveEntry.findFirst({ where: { companyId, id } }),
  remove: (tx: Tx, companyId: string, id: string) => tx.leaveEntry.deleteMany({ where: { companyId, id } }),
};
