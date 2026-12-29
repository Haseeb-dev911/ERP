import { releaseFromHr } from "../../../../hr/src/modules/employees/employees.history";
import { withTenant, type Tx } from "../../../../src/database/prisma";
import { audit } from "../../../../src/shared/audit";
import { AppError } from "../../../../src/shared/errors";
import type { Ctx } from "../../../../src/shared/http";
import { nextCode } from "../../setup";
import { markOpenRunStale } from "../runs/stale";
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

/** Names the field when an id is not one of this company's, instead of a bare foreign key error. */
async function assertMasters(tx: Tx, companyId: string, { departmentId, designationId, netSalaryAccountId }: Omit<EmployeeInput, "components">) {
  const [department, designation, account] = [
    await tx.department.count({ where: { companyId, id: departmentId } }),
    await tx.designation.count({ where: { companyId, id: designationId } }),
    await tx.account.count({ where: { companyId, id: netSalaryAccountId } }),
  ];
  const errors = [
    ...(department ? [] : [{ field: "departmentId", message: "Select a department." }]),
    ...(designation ? [] : [{ field: "designationId", message: "Select a designation." }]),
    ...(account ? [] : [{ field: "netSalaryAccountId", message: "Select an account." }]),
  ];
  if (errors.length) throw AppError.badRequest("Some selections no longer exist.", errors);
}

export const employeesService = {
  list: (ctx: Ctx) => withTenant(ctx.companyId, (tx) => repo.list(tx, ctx.companyId)),
  get: (ctx: Ctx, id: string) =>
    withTenant(ctx.companyId, async (tx) => {
      const row = await repo.find(tx, ctx.companyId, id);
      if (!row) throw AppError.notFound("Employee not found.");
      return row;
    }),
  create: (ctx: Ctx, { components, ...data }: EmployeeInput) =>
    withTenant(ctx.companyId, async (tx) => {
      await assertMasters(tx, ctx.companyId, data);
      await assertComponents(tx, ctx.companyId, components);
      const code = nextCode("EMP", await repo.codes(tx, ctx.companyId), 4);
      const row = await repo.create(tx, { ...data, code, companyId: ctx.companyId });
      await repo.replaceComponents(tx, ctx.companyId, row.id, components);
      await audit(tx, ctx, "Created", `employee ${code}`, "Created employee");
      return row;
    }),
  update: (ctx: Ctx, id: string, { components, ...data }: EmployeeInput) =>
    withTenant(ctx.companyId, async (tx) => {
      await assertMasters(tx, ctx.companyId, data);
      await assertComponents(tx, ctx.companyId, components);
      const row = await repo.update(tx, ctx.companyId, id, data);
      await repo.replaceComponents(tx, ctx.companyId, id, components);
      // Late rate, memberships and province are read at calculation time.
      await markOpenRunStale(tx, ctx.companyId);
      await audit(tx, ctx, "Updated", `employee ${row.code}`, "Updated employee");
      return row;
    }),
  remove: (ctx: Ctx, id: string) =>
    withTenant(ctx.companyId, async (tx) => {
      // An HR company shares these rows, and deleting one would take its HR records with it.
      await releaseFromHr(tx, ctx.companyId, id);
      const row = await repo.remove(tx, ctx.companyId, id);
      await audit(tx, ctx, "Deleted", `employee ${row.code}`, "Deleted employee");
    }),
};
