import type { Tx } from "../../../../src/database/prisma";
import type { Prisma } from "../../../../src/generated/prisma/client";
import { hrHistory } from "./employees.history";

const listInclude = {
  department: { select: { name: true } },
  designation: { select: { name: true } },
  hr: { include: { team: { select: { name: true } } } },
  hrApprovers: { where: { kind: "LEAVE" }, include: { approver: { select: { firstName: true, lastName: true } } } },
  components: { select: { component: { select: { code: true } } } },
} satisfies Prisma.EmployeeInclude;

export const employeesRepository = {
  list: (tx: Tx, companyId: string) => tx.employee.findMany({ where: { companyId }, include: listInclude, orderBy: { code: "asc" } }),
  find: (tx: Tx, companyId: string, id: string) =>
    tx.employee.findFirst({ where: { companyId, id }, include: { ...listInclude, hr: true, hrApprovers: true } }),
  codes: async (tx: Tx, companyId: string) => (await tx.employee.findMany({ where: { companyId }, select: { code: true } })).map((r) => r.code),
  /** Whether another employee already has this reference number or work email. */
  taken: (tx: Tx, companyId: string, field: "externalCode" | "email", value: string, exceptId?: string) =>
    tx.employee.findFirst({
      where: { companyId, [field]: { equals: value, mode: "insensitive" }, ...(exceptId ? { id: { not: exceptId } } : {}) },
      select: { code: true },
    }),
  /** Records that must survive: an employee with any of these is terminated, not deleted. */
  history: async (tx: Tx, companyId: string, employeeId: string) => {
    const where = { companyId, employeeId };
    const counts = {
      payslips: await tx.payslip.count({ where }),
      loans: await tx.loan.count({ where }),
      advances: await tx.advance.count({ where }),
      "unpaid leave entries": await tx.leaveEntry.count({ where }),
    };
    const payroll = Object.entries(counts).filter(([, n]) => n).map(([name]) => name);
    return [...payroll, ...(await hrHistory(tx, companyId, employeeId))];
  },
};
