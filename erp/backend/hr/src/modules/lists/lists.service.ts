import { z } from "zod";
import { organisationService } from "../../../../payroll/src/modules/organisation/organisation.service";
import { withTenant, type Tx } from "../../../../src/database/prisma";
import { audit } from "../../../../src/shared/audit";
import { AppError } from "../../../../src/shared/errors";
import type { Ctx } from "../../../../src/shared/http";
import { optional, required } from "../../../../src/shared/validation";
import { code, LISTS } from "./lists.catalogue";

export const listValueSchema = z.strictObject({ name: required(80), detail: optional(300), active: z.boolean().optional() });
type Input = z.output<typeof listValueSchema>;

/** Lists kept in the payroll tables, so HR and payroll share one set. */
const SHARED = { department: "department", job_title: "designation" } as const;
const shared = (list: string) => SHARED[list as keyof typeof SHARED];

function definition(list: string) {
  const def = Object.hasOwn(LISTS, list) ? LISTS[list] : undefined;
  if (!def) throw AppError.notFound("List not found.");
  return def;
}

function editable(list: string) {
  const def = definition(list);
  if (def.system) throw AppError.conflict(`${def.label} values are shared with payroll and cannot be changed.`);
  return def;
}

export async function valuesIn(tx: Tx, companyId: string, list: string): Promise<{ id: string; code: string; name: string; detail: string | null; active: boolean }[]> {
  const def = definition(list);
  if (def.system) return def.system.map((name, i) => ({ id: name, code: code(def.prefix, i + 1), name, detail: null, active: true }));
  const kind = shared(list);
  if (kind) {
    const table = (kind === "department" ? tx.department : tx.designation) as Tx["department"];
    return (await table.findMany({ where: { companyId }, orderBy: { code: "asc" } })).map((r) => ({ id: r.id, code: r.code, name: r.name, detail: null, active: r.active }));
  }
  return tx.hrListValue.findMany({ where: { companyId, list }, orderBy: { code: "asc" }, select: { id: true, code: true, name: true, detail: true, active: true } });
}

/** Creates the starting values of every list for a new HR company. */
export async function seedLists(tx: Tx, companyId: string) {
  await tx.hrListValue.createMany({
    data: Object.entries(LISTS).flatMap(([list, def]) =>
      (def.defaults ?? []).map((name, i) => ({ companyId, list, name, nameKey: name.toLowerCase(), code: code(def.prefix, i + 1) }))),
  });
}

export const listsService = {
  catalogue: () => Object.entries(LISTS).map(([key, def]) => ({ key, label: def.label, system: !!def.system })),
  values: (ctx: Ctx, list: string) => withTenant(ctx.companyId, (tx) => valuesIn(tx, ctx.companyId, list)),

  async create(ctx: Ctx, list: string, input: Input) {
    const def = editable(list);
    const kind = shared(list);
    if (kind) return organisationService.create(ctx, kind, input.name);
    return withTenant(ctx.companyId, async (tx) => {
      const used = await tx.hrListValue.findMany({ where: { companyId: ctx.companyId, list }, select: { code: true } });
      const next = used.reduce((n, r) => Math.max(n, Number(r.code.split("-")[1]) || 0), 0) + 1;
      const row = await tx.hrListValue.create({
        data: { companyId: ctx.companyId, list, name: input.name, nameKey: input.name.toLowerCase(), detail: input.detail, code: code(def.prefix, next) },
      });
      await audit(tx, ctx, "Created", `${def.label} ${row.code}`, `Added ${row.name}`);
      return row;
    });
  },

  async update(ctx: Ctx, list: string, id: string, input: Input) {
    const def = editable(list);
    const kind = shared(list);
    if (kind) return organisationService.update(ctx, kind, id, { name: input.name, active: input.active });
    return withTenant(ctx.companyId, async (tx) => {
      if (!(await tx.hrListValue.findFirst({ where: { companyId: ctx.companyId, list, id } }))) throw AppError.notFound();
      const row = await tx.hrListValue.update({
        where: { companyId_id: { companyId: ctx.companyId, id } },
        data: { name: input.name, nameKey: input.name.toLowerCase(), detail: input.detail, active: input.active },
      });
      await audit(tx, ctx, "Updated", `${def.label} ${row.code}`, `Updated ${row.name}`);
      return row;
    });
  },

  async remove(ctx: Ctx, list: string, id: string) {
    const def = editable(list);
    const kind = shared(list);
    // The database refuses while employees still use the value.
    if (kind) return organisationService.remove(ctx, kind, id);
    return withTenant(ctx.companyId, async (tx) => {
      if (!(await tx.hrListValue.findFirst({ where: { companyId: ctx.companyId, list, id } }))) throw AppError.notFound();
      const row = await tx.hrListValue.delete({ where: { companyId_id: { companyId: ctx.companyId, id } } });
      await audit(tx, ctx, "Deleted", `${def.label} ${row.code}`, `Deleted ${row.name}`);
    });
  },
};
