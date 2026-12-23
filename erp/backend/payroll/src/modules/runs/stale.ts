import type { Tx } from "../../../../src/database/prisma";

/** Inputs changed: the open payroll must be calculated again before it can be approved. */
export const markOpenRunStale = (tx: Tx, companyId: string) =>
  tx.payrollRun.updateMany({ where: { companyId, status: "OPEN" }, data: { calculatedAt: null } });
