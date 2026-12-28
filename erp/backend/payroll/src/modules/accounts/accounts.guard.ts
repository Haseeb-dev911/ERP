import type { Tx } from "../../../../src/database/prisma";
import { AppError } from "../../../../src/shared/errors";

/** Advance, loan and repayment accounts have no foreign key, so their company is checked here. */
export async function assertAccounts(tx: Tx, companyId: string, ids: string[]) {
  const wanted = [...new Set(ids)];
  if ((await tx.account.count({ where: { companyId, id: { in: wanted } } })) !== wanted.length) {
    throw AppError.badRequest("Invalid account.");
  }
}
