import type { Tx } from "../database/prisma";
import type { Ctx } from "./http";

/** Written inside the caller's tenant transaction, so it commits with the change. */
export function audit(tx: Tx, ctx: Ctx, event: "Created" | "Updated" | "Deleted" | "Action", record: string, summary: string) {
  return tx.auditLog.create({
    data: { companyId: ctx.companyId, userId: ctx.user.id, userName: ctx.user.name, event, record, summary, ip: ctx.ip },
  });
}
