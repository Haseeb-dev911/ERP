import type { z } from "zod";
import { withTenant } from "../../../../src/database/prisma";
import { audit } from "../../../../src/shared/audit";
import { AppError } from "../../../../src/shared/errors";
import type { Ctx } from "../../../../src/shared/http";
import { markOpenRunStale } from "../runs/stale";
import { leavesRepository as repo } from "./leaves.repository";
import type { batchSchema, updateSchema } from "./leaves.validation";

export const leavesService = {
  list: (ctx: Ctx) => withTenant(ctx.companyId, (tx) => repo.list(tx, ctx.companyId)),
  create: (ctx: Ctx, { month, recordDate, rows }: z.output<typeof batchSchema>) =>
    withTenant(ctx.companyId, async (tx) => {
      if (await repo.runForMonth(tx, ctx.companyId, month)) throw AppError.conflict("This month already has a payroll.", "month");
      await repo.createMany(tx, rows.map((r) => ({ ...r, month, recordDate, companyId: ctx.companyId })));
      await audit(tx, ctx, "Created", "unpaid leaves", `Recorded ${rows.length} entry(ies)`);
    }),
  update: (ctx: Ctx, id: string, input: z.output<typeof updateSchema>) =>
    withTenant(ctx.companyId, async (tx) => {
      const row = await repo.find(tx, ctx.companyId, id);
      if (!row) throw AppError.notFound();
      const run = await repo.runForMonth(tx, ctx.companyId, row.month);
      if (run?.status === "APPROVED") throw AppError.conflict("This month's payroll is approved.");
      await tx.leaveEntry.updateMany({ where: { companyId: ctx.companyId, id }, data: input });
      await markOpenRunStale(tx, ctx.companyId);
      await audit(tx, ctx, "Updated", "unpaid leave", "Edited entry");
    }),
  remove: (ctx: Ctx, id: string) =>
    withTenant(ctx.companyId, async (tx) => {
      const row = await repo.find(tx, ctx.companyId, id);
      if (!row) throw AppError.notFound();
      const run = await repo.runForMonth(tx, ctx.companyId, row.month);
      if (run?.status === "APPROVED") throw AppError.conflict("This month's payroll is approved.");
      await repo.remove(tx, ctx.companyId, id);
      await markOpenRunStale(tx, ctx.companyId);
      await audit(tx, ctx, "Deleted", "unpaid leave", "Deleted entry");
    }),
};
