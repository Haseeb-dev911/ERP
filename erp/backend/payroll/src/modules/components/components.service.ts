import type { z } from "zod";
import { withTenant } from "../../../../src/database/prisma";
import { audit } from "../../../../src/shared/audit";
import { AppError } from "../../../../src/shared/errors";
import type { Ctx } from "../../../../src/shared/http";
import { nextCode } from "../../setup";
import { componentsRepository as repo } from "./components.repository";
import type { createSchema, updateSchema } from "./components.validation";

const permissionFor = { EARNING: "components_earnings", DEDUCTION: "components_deductions", SYSTEM: "components_system" };

function assertAllowed(ctx: Ctx, kind: keyof typeof permissionFor, action: "add" | "edit") {
  if (!ctx.permissions.has(`payroll.${permissionFor[kind]}.${action}`)) throw AppError.forbidden();
}

export const componentsService = {
  list: (ctx: Ctx) =>
    withTenant(ctx.companyId, async (tx) => {
      const rows = await repo.list(tx, ctx.companyId);
      // People who build payslips or employees must be able to pick components.
      const picker = ["payroll.calculation.edit", "payroll.calculation.bulk_update", "payroll.employees.access"].some((p) => ctx.permissions.has(p));
      return picker ? rows : rows.filter((r) => ctx.permissions.has(`payroll.${permissionFor[r.kind]}.access`));
    }),
  create: (ctx: Ctx, input: z.output<typeof createSchema>) => {
    assertAllowed(ctx, input.kind, "add");
    return withTenant(ctx.companyId, async (tx) => {
      const prefix = input.kind === "EARNING" ? "E" : "D";
      const code = nextCode(prefix, (await repo.list(tx, ctx.companyId)).map((r) => r.code), 3);
      const row = await repo.create(tx, { ...input, code, companyId: ctx.companyId });
      await audit(tx, ctx, "Created", `component ${code}`, `Created component ${row.name}`);
      return row;
    });
  },
  update: (ctx: Ctx, id: string, input: z.output<typeof updateSchema>) =>
    withTenant(ctx.companyId, async (tx) => {
      const current = await repo.find(tx, ctx.companyId, id);
      if (!current) throw AppError.notFound();
      assertAllowed(ctx, current.kind, "edit");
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
