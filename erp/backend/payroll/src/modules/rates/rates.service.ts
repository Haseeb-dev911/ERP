import type { z } from "zod";
import { withTenant } from "../../../../src/database/prisma";
import { cache, companyScope, TTL } from "../../../../src/infrastructure/cache/cache.service";
import { audit } from "../../../../src/shared/audit";
import type { Ctx } from "../../../../src/shared/http";
import { applyPakistanDefaults } from "../../pakistan";
import { markOpenRunStale } from "../runs/stale";
import { ratesRepository as repo } from "./rates.repository";
import type { schemesSchema, slabsSchema, statutorySchema } from "./rates.validation";

export const ratesService = {
  pakistanDefaults: (ctx: Ctx) =>
    withTenant(ctx.companyId, async (tx) => {
      await applyPakistanDefaults(tx, ctx.companyId);
      await markOpenRunStale(tx, ctx.companyId);
      await audit(tx, ctx, "Updated", "rates", "Loaded Pakistan default rates");
    }),
  statutory: (ctx: Ctx) => cache.wrap(companyScope(ctx.companyId), "statutory", TTL.rates, () => withTenant(ctx.companyId, (tx) => repo.statutory(tx, ctx.companyId))),
  slabs: (ctx: Ctx, year: number) => cache.wrap(companyScope(ctx.companyId), `slabs:${year}`, TTL.rates, () => withTenant(ctx.companyId, (tx) => repo.slabs(tx, ctx.companyId, year))),
  schemes: (ctx: Ctx) => cache.wrap(companyScope(ctx.companyId), "schemes", TTL.rates, () => withTenant(ctx.companyId, (tx) => repo.schemes(tx, ctx.companyId))),
  saveStatutory: (ctx: Ctx, input: z.output<typeof statutorySchema>) =>
    withTenant(ctx.companyId, async (tx) => {
      await repo.saveStatutory(tx, ctx.companyId, input);
      await markOpenRunStale(tx, ctx.companyId);
      await audit(tx, ctx, "Updated", "statutory rates", "Updated EOBI, provident fund and day-rate settings");
    }),
  saveSlabs: (ctx: Ctx, input: z.output<typeof slabsSchema>) =>
    withTenant(ctx.companyId, async (tx) => {
      await repo.replaceSlabs(tx, ctx.companyId, input);
      await markOpenRunStale(tx, ctx.companyId);
      await audit(tx, ctx, "Updated", `tax slabs ${input.taxYear}`, "Updated income tax slabs");
    }),
  saveSchemes: (ctx: Ctx, input: z.output<typeof schemesSchema>) =>
    withTenant(ctx.companyId, async (tx) => {
      await repo.saveSchemes(tx, ctx.companyId, input);
      await markOpenRunStale(tx, ctx.companyId);
      await audit(tx, ctx, "Updated", "social security", "Updated social security schemes");
    }),
};
