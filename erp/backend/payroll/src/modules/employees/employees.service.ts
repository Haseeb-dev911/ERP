import { withTenant, type Tx } from "../../../../src/database/prisma";
import { audit } from "../../../../src/shared/audit";
import { AppError } from "../../../../src/shared/errors";
import type { Ctx } from "../../../../src/shared/http";
import { nextCode } from "../../setup";
import { employeesRepository as repo } from "./employees.repository";
import type { EmployeeInput } from "./employees.validation";

async function assertComponents(tx: Tx, companyId: string, rows: EmployeeInput["components"]) {
  const found = await repo.componentsByIds(tx, companyId, rows.map((r) => r.componentId));
  if (found.length !== rows.length || found.some((c) => c.kind === "SYSTEM")) {
    throw AppError.badRequest("Invalid salary component.", [{ field: "components", message: "Invalid component." }]);
  }
  if (!found.some((c) => c.code === "E001")) {
    throw AppError.badRequest("Basic Salary is required.", [{ field: "components", message: "Basic Salary is required." }]);
  }
}

export const employeesService = {
  list: (ctx: Ctx) =>
    withTenant(ctx.companyId, async (tx) => {
      const rows = await repo.list(tx, ctx.companyId);
      if (ctx.permissions.has("payroll.employees.access")) return rows;
      // Loan, advance and attendance screens only need to know who the person is.
      return rows.map((e) => ({
        id: e.id, code: e.code, firstName: e.firstName, lastName: e.lastName, status: e.status,
        lateAllowed: e.lateAllowed, department: e.department, designation: e.designation,
      }));
    }),
  get: (ctx: Ctx, id: string) =>
    withTenant(ctx.companyId, async (tx) => {
      const row = await repo.find(tx, ctx.companyId, id);
      if (!row) throw AppError.notFound("Employee not found.");
      return row;
    }),
  create: (ctx: Ctx, { components, ...data }: EmployeeInput) =>
    withTenant(ctx.companyId, async (tx) => {
      await assertComponents(tx, ctx.companyId, components);
      const code = nextCode("EMP", await repo.codes(tx, ctx.companyId), 4);
      const row = await repo.create(tx, { ...data, code, companyId: ctx.companyId });
      await repo.replaceComponents(tx, ctx.companyId, row.id, components);
      await audit(tx, ctx, "Created", `employee ${code}`, "Created employee");
      return row;
    }),
  update: (ctx: Ctx, id: string, { components, ...data }: EmployeeInput) =>
    withTenant(ctx.companyId, async (tx) => {
      await assertComponents(tx, ctx.companyId, components);
      const row = await repo.update(tx, ctx.companyId, id, data);
      await repo.replaceComponents(tx, ctx.companyId, id, components);
      await audit(tx, ctx, "Updated", `employee ${row.code}`, "Updated employee");
      return row;
    }),
  remove: (ctx: Ctx, id: string) =>
    withTenant(ctx.companyId, async (tx) => {
      const row = await repo.remove(tx, ctx.companyId, id);
      await audit(tx, ctx, "Deleted", `employee ${row.code}`, "Deleted employee");
    }),
};
