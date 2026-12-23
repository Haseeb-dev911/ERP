import type { Tx } from "../../../../src/database/prisma";

export type Kind = "department" | "designation";
// Departments and designations share one shape.
const table = (tx: Tx, kind: Kind) => (kind === "department" ? tx.department : tx.designation) as Tx["department"];

export const organisationRepository = {
  list: (tx: Tx, kind: Kind, companyId: string) =>
    table(tx, kind).findMany({ where: { companyId }, include: { _count: { select: { employees: true } } }, orderBy: { code: "asc" } }),
  codes: async (tx: Tx, kind: Kind, companyId: string) =>
    (await table(tx, kind).findMany({ where: { companyId }, select: { code: true } })).map((r) => r.code),
  create: (tx: Tx, kind: Kind, data: { companyId: string; code: string; name: string; nameKey: string }) => table(tx, kind).create({ data }),
  update: (tx: Tx, kind: Kind, companyId: string, id: string, data: { name?: string; nameKey?: string; active?: boolean }) =>
    table(tx, kind).update({ where: { companyId_id: { companyId, id } }, data }),
  remove: (tx: Tx, kind: Kind, companyId: string, id: string) => table(tx, kind).delete({ where: { companyId_id: { companyId, id } } }),
};
