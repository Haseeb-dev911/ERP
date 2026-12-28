import { withTenant } from "../../../../src/database/prisma";
import { cache, companyScope, TTL } from "../../../../src/infrastructure/cache/cache.service";
import { audit } from "../../../../src/shared/audit";
import type { Ctx } from "../../../../src/shared/http";
import { nextCode } from "../../setup";
import { organisationRepository as repo, type Kind } from "./organisation.repository";

const prefix = { department: "DP", designation: "DG" };

export const organisationService = {
  list: (ctx: Ctx, kind: Kind) =>
    cache.wrap(companyScope(ctx.companyId), kind, TTL.list, () =>
      withTenant(ctx.companyId, async (tx) =>
        (await repo.list(tx, kind, ctx.companyId)).map(({ _count, ...r }) => ({ ...r, employees: _count.employees }))
      )
    ),
  create: (ctx: Ctx, kind: Kind, name: string) =>
    withTenant(ctx.companyId, async (tx) => {
      const code = nextCode(prefix[kind], await repo.codes(tx, kind, ctx.companyId), 3);
      const row = await repo.create(tx, kind, { companyId: ctx.companyId, code, name, nameKey: name.toLowerCase() });
      await audit(tx, ctx, "Created", `${kind} ${code}`, `Created ${kind} ${name}`);
      return row;
    }),
  update: (ctx: Ctx, kind: Kind, id: string, input: { name?: string; active?: boolean }) =>
    withTenant(ctx.companyId, async (tx) => {
      const row = await repo.update(tx, kind, ctx.companyId, id, { ...input, nameKey: input.name?.toLowerCase() });
      await audit(tx, ctx, "Updated", `${kind} ${row.code}`, `Updated ${kind} ${row.name}`);
      return row;
    }),
  remove: (ctx: Ctx, kind: Kind, id: string) =>
    withTenant(ctx.companyId, async (tx) => {
      const row = await repo.remove(tx, kind, ctx.companyId, id);
      await audit(tx, ctx, "Deleted", `${kind} ${row.code}`, `Deleted ${kind} ${row.name}`);
    }),
};
