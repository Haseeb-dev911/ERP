import { withTenant } from "../../../../src/database/prisma";
import { cache, companyScope, TTL } from "../../../../src/infrastructure/cache/cache.service";
import { audit } from "../../../../src/shared/audit";
import type { Ctx } from "../../../../src/shared/http";
import { accountsRepository as repo } from "./accounts.repository";

export const accountsService = {
  list: (ctx: Ctx) => cache.wrap(companyScope(ctx.companyId), "accounts", TTL.list, () => withTenant(ctx.companyId, (tx) => repo.list(tx, ctx.companyId))),
  create: (ctx: Ctx, input: { number: string; name: string; isBank: boolean }) =>
    withTenant(ctx.companyId, async (tx) => {
      const row = await repo.create(tx, { ...input, companyId: ctx.companyId });
      await audit(tx, ctx, "Created", `account ${row.number}`, `Created account ${row.name}`);
      return row;
    }),
  update: (ctx: Ctx, id: string, input: { name?: string; isBank?: boolean; active?: boolean }) =>
    withTenant(ctx.companyId, async (tx) => {
      const row = await repo.update(tx, ctx.companyId, id, input);
      await audit(tx, ctx, "Updated", `account ${row.number}`, `Updated account ${row.name}`);
      return row;
    }),
};
