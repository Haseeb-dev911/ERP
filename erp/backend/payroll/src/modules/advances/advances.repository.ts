import type { Tx } from "../../../../src/database/prisma";
import type { Prisma } from "../../../../src/generated/prisma/client";

export const advancesRepository = {
  list: (tx: Tx, companyId: string) =>
    tx.advance.findMany({
      where: { companyId },
      include: { employee: { select: { code: true, firstName: true, lastName: true } } },
      orderBy: { createdAt: "desc" },
    }),
  createMany: (tx: Tx, data: Prisma.AdvanceCreateManyInput[]) => tx.advance.createMany({ data }),
  find: (tx: Tx, companyId: string, id: string) => tx.advance.findFirst({ where: { companyId, id } }),
  remove: (tx: Tx, companyId: string, id: string) => tx.advance.deleteMany({ where: { companyId, id } }),
};
