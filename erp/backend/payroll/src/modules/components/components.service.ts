import type { z } from "zod";
import { withTenant } from "../../../../src/database/prisma";
import { cache, companyScope, TTL } from "../../../../src/infrastructure/cache/cache.service";
import { audit } from "../../../../src/shared/audit";
import { AppError } from "../../../../src/shared/errors";
import type { Ctx } from "../../../../src/shared/http";
import { nextCode } from "../../setup";
import { componentsRepository as repo } from "./components.repository";
import type { createSchema, updateSchema } from "./components.validation";

export const componentsService = {
  list: (ctx: Ctx) => cache.wrap(companyScope(ctx.companyId), "components", TTL.list, () => withTenant(ctx.companyId, (tx) => repo.list(tx, ctx.companyId))),
  create: (ctx: Ctx, input: z.output<typeof createSchema>) =>
    withTenant(ctx.companyId, async (tx) => {
      const prefix = input.kind === "EARNING" ? "E" : "D";
      const code = nextCode(prefix, (await repo.list(tx, ctx.companyId)).map((r) => r.code), 3);
      const row = await repo.create(tx, { ...input, code, companyId: ctx.companyId });
      await audit(tx, ctx, "Created", `component ${code}`, `Created component ${row.name}`);
      return row;
    }),
  update: (ctx: Ctx, id: string, input: z.output<typeof updateSchema>) =>
    withTenant(ctx.companyId, async (tx) => {
      const current = await repo.find(tx, ctx.companyId, id);
      if (!current) throw AppError.notFound();
      // System components keep their name, type and classification.
      if (current.kind === "SYSTEM" && (input.name !== undefined || input.deductionType !== undefined || input.active !== undefined)) {
        throw AppError.badRequest("Only the account and tax flags of a system component can be changed.");
      }
      if (current.code === "E001" && input.active === false) throw AppError.badRequest("Basic Salary cannot be deactivated.");
      const row = await repo.update(tx, ctx.companyId, id, input);
      await audit(tx, ctx, "Updated", `component ${row.code}`, `Updated component ${row.name}`);
      return row;
    }),
};
