import type { Tx } from "../../../../src/database/prisma";
import { AppError } from "../../../../src/shared/errors";
import { removeFiles } from "../../shared/files";
import { PHOTO } from "../../shared/photo";

/** HR records that must survive: an employee with any of these is terminated, not deleted. */
export async function hrHistory(tx: Tx, companyId: string, employeeId: string) {
  const where = { companyId, employeeId };
  const counts = {
    leaves: await tx.hrLeave.count({ where }),
    "attendance records": await tx.hrAttendance.count({ where }),
    "TOIL entries": await tx.hrToil.count({ where }),
    "overtime entries": await tx.hrOvertime.count({ where }),
    expenses: await tx.hrExpense.count({ where }),
    "claims to approve": await tx.hrExpenseClaim.count({ where: { companyId, managerId: employeeId } }),
  };
  return Object.entries(counts).filter(([, n]) => n).map(([name]) => name);
}

/** What a cascading delete cannot take care of: attachments, and linked records (children first). */
export async function clearRecords(tx: Tx, companyId: string, employeeId: string) {
  const records = (await tx.hrRecord.findMany({ where: { companyId, employeeId }, select: { id: true } })).map((r) => r.id);
  await removeFiles(tx, companyId, "record", { in: records });
  await removeFiles(tx, companyId, PHOTO, employeeId);
  for (const kind of ["deliverable", "objective"]) await tx.hrRecord.deleteMany({ where: { companyId, employeeId, kind } });
}

/** For a delete made from payroll. A payroll-only company has no HR rows, so nothing changes for it. */
export async function releaseFromHr(tx: Tx, companyId: string, employeeId: string) {
  const history = await hrHistory(tx, companyId, employeeId);
  if (history.length) throw AppError.conflict(`This employee has ${history.join(", ")} in HR, so the record is kept. Record a termination instead.`);
  await clearRecords(tx, companyId, employeeId);
}
