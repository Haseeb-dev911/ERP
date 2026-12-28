import type { z } from "zod";
import { withTenant } from "../../../../src/database/prisma";
import { audit } from "../../../../src/shared/audit";
import { AppError } from "../../../../src/shared/errors";
import type { Ctx } from "../../../../src/shared/http";
import { assertAccounts } from "../accounts/accounts.guard";
import { markOpenRunStale } from "../runs/stale";
import { advancesRepository as repo } from "./advances.repository";
import type { batchSchema, updateSchema } from "./advances.validation";

export const advancesService = {
  list: (ctx: Ctx) => withTenant(ctx.companyId, (tx) => repo.list(tx, ctx.companyId)),
  create: (ctx: Ctx, { rows, ...header }: z.output<typeof batchSchema>) =>
    withTenant(ctx.companyId, async (tx) => {
      await assertAccounts(tx, ctx.companyId, [header.bankAccountId, ...rows.map((r) => r.accountId)]);
      await repo.createMany(tx, rows.map((r) => ({ ...header, ...r, companyId: ctx.companyId })));
      await markOpenRunStale(tx, ctx.companyId);
      await audit(tx, ctx, "Created", "advances", `Created ${rows.length} advance(s)`);
    }),
  update: (ctx: Ctx, id: string, input: z.output<typeof updateSchema>) =>
    withTenant(ctx.companyId, async (tx) => {
      const row = await repo.find(tx, ctx.companyId, id);
      if (!row) throw AppError.notFound("Advance not found.");
      if (row.recoveredRunId) throw AppError.conflict("This advance was already recovered in a payroll.");
      await assertAccounts(tx, ctx.companyId, [input.accountId, input.bankAccountId]);
      await tx.advance.updateMany({ where: { companyId: ctx.companyId, id }, data: input });
      await markOpenRunStale(tx, ctx.companyId);
      await audit(tx, ctx, "Updated", "advance", "Edited advance");
    }),
  remove: (ctx: Ctx, id: string) =>
    withTenant(ctx.companyId, async (tx) => {
      const row = await repo.find(tx, ctx.companyId, id);
      if (!row) throw AppError.notFound("Advance not found.");
      if (row.recoveredRunId) throw AppError.conflict("This advance was already recovered in a payroll.");
      await repo.remove(tx, ctx.companyId, id);
      await markOpenRunStale(tx, ctx.companyId);
      await audit(tx, ctx, "Deleted", "advance", "Deleted advance");
    }),
};
