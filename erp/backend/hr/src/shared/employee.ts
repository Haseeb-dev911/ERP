import type { Tx } from "../../../src/database/prisma";
import { AppError } from "../../../src/shared/errors";

export const fullName = (e: { firstName: string; lastName?: string | null }) => [e.firstName, e.lastName].filter(Boolean).join(" ");

/** The employee, only if it belongs to this company. */
export async function requireEmployee(tx: Tx, companyId: string, id: string) {
  const employee = await tx.employee.findFirst({ where: { companyId, id }, include: { hr: true, department: true, designation: true } });
  if (!employee) throw AppError.notFound("Employee not found.");
  return employee;
}

/**
 * Serialises everything that checks then writes for one employee (leave quota, open shift,
 * TOIL balance, claims), so two requests cannot both pass the same check.
 */
export async function lockEmployee(tx: Tx, companyId: string, id: string) {
  await tx.$queryRaw`SELECT "id" FROM "payroll_employees" WHERE "companyId" = ${companyId}::uuid AND "id" = ${id}::uuid FOR UPDATE`;
  return requireEmployee(tx, companyId, id);
}

/** Serialises company-wide checks such as "is this reference number free". */
export const lockCompany = (tx: Tx, companyId: string) => tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${companyId}))`;
