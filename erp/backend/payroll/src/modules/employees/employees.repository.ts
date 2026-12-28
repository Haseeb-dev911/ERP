import type { Tx } from "../../../../src/database/prisma";
import type { Prisma } from "../../../../src/generated/prisma/client";

const include = { department: true, designation: true, components: { include: { component: true } } } satisfies Prisma.EmployeeInclude;

export const employeesRepository = {
  list: (tx: Tx, companyId: string) =>
    tx.employee.findMany({ where: { companyId }, include: { department: true, designation: true }, orderBy: { code: "asc" } }),
  find: (tx: Tx, companyId: string, id: string) => tx.employee.findFirst({ where: { companyId, id }, include }),
  codes: async (tx: Tx, companyId: string) =>
    (await tx.employee.findMany({ where: { companyId }, select: { code: true } })).map((r) => r.code),
  create: (tx: Tx, data: Prisma.EmployeeUncheckedCreateInput) => tx.employee.create({ data }),
  update: (tx: Tx, companyId: string, id: string, data: Prisma.EmployeeUncheckedUpdateInput) =>
    tx.employee.update({ where: { companyId_id: { companyId, id } }, data }),
  remove: (tx: Tx, companyId: string, id: string) => tx.employee.delete({ where: { companyId_id: { companyId, id } } }),
  componentsByIds: (tx: Tx, companyId: string, ids: string[]) => tx.component.findMany({ where: { companyId, id: { in: ids } } }),
  replaceComponents: async (tx: Tx, companyId: string, employeeId: string, rows: { componentId: string; unit: string; rate: string }[]) => {
    await tx.employeeComponent.deleteMany({ where: { companyId, employeeId } });
    await tx.employeeComponent.createMany({ data: rows.map((r) => ({ ...r, companyId, employeeId })) });
  },
};
