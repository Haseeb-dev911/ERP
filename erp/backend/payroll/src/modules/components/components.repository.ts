import type { Tx } from "../../../../src/database/prisma";
import type { Prisma } from "../../../../src/generated/prisma/client";

export const componentsRepository = {
  list: (tx: Tx, companyId: string) =>
    tx.component.findMany({ where: { companyId }, include: { account: true }, orderBy: { code: "asc" } }),
  find: (tx: Tx, companyId: string, id: string) => tx.component.findFirst({ where: { companyId, id } }),
  create: (tx: Tx, data: Prisma.ComponentUncheckedCreateInput) => tx.component.create({ data }),
  update: (tx: Tx, companyId: string, id: string, data: Prisma.ComponentUncheckedUpdateInput) =>
    tx.component.update({ where: { companyId_id: { companyId, id } }, data }),
};
