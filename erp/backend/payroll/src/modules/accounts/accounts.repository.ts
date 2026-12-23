import type { Tx } from "../../../../src/database/prisma";

export const accountsRepository = {
  list: (tx: Tx, companyId: string) => tx.account.findMany({ where: { companyId }, orderBy: { number: "asc" } }),
  create: (tx: Tx, data: { companyId: string; number: string; name: string; isBank: boolean }) => tx.account.create({ data }),
  update: (tx: Tx, companyId: string, id: string, data: { name?: string; isBank?: boolean; active?: boolean }) =>
    tx.account.update({ where: { companyId_id: { companyId, id } }, data }),
};
