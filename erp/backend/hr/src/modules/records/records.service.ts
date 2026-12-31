import { Decimal } from "decimal.js";
import { markOpenRunStale } from "../../../../payroll/src/modules/runs/stale";
import { withTenant, type Tx } from "../../../../src/database/prisma";
import type { Prisma } from "../../../../src/generated/prisma/client";
import { audit } from "../../../../src/shared/audit";
import { AppError } from "../../../../src/shared/errors";
import type { Ctx } from "../../../../src/shared/http";
import { lockEmployee, requireEmployee } from "../../shared/employee";
import { compact, schemaFrom } from "../../shared/fields";
import { removeFiles } from "../../shared/files";
import { utcDate } from "../../shared/time";
import { assertChoices } from "../employees/employees.service";
import { KINDS, moneyKeys, type KindDef } from "./records.kinds";

export function kindOf(kind: string): KindDef {
  if (!Object.hasOwn(KINDS, kind)) throw AppError.notFound("Unknown record type.");
  return KINDS[kind]!;
}

const fieldError = (field: string, message: string) => AppError.badRequest(message, [{ field, message }]);
type Data = Record<string, string | boolean | undefined>;

const noMoney = () => AppError.forbidden("Salary and cost figures need the salary permission.");
const entered = (body: unknown, keys: string[]) => keys.some((key) => !!(body as Data | undefined)?.[key]);

const SWAP_COLUMN = { ANNUAL: "annualPolicyId", CASUAL: "casualPolicyId", SICK: "sickPolicyId" } as const;

async function validate(tx: Tx, companyId: string, employeeId: string, kind: string, def: KindDef, body: unknown) {
  const parsed = schemaFrom(def.fields).safeParse(body ?? {});
  if (!parsed.success) {
    throw new AppError("Validation failed.", 400, "VALIDATION_ERROR",
      parsed.error.issues.map((i) => ({ field: i.path.join("."), message: i.message })));
  }
  const { parentId, ...data } = compact(parsed.data) as Data & { parentId?: string };
  await assertChoices(tx, companyId, def.fields, data);
  if (def.parent && !(await tx.hrRecord.count({ where: { companyId, employeeId, id: parentId, kind: def.parent } }))) {
    throw fieldError("parentId", `Select one of this employee's ${def.parent} records.`);
  }
  if (data.reviewerId && !(await tx.employee.count({ where: { companyId, id: data.reviewerId as string } }))) {
    throw fieldError("reviewerId", "Select an employee.");
  }
  if (data.startDate && data.endDate && data.endDate < data.startDate) throw fieldError("endDate", "Cannot be before the start date.");
  if (data.setReminder && !data.reminderDate) throw fieldError("reminderDate", "Choose when to be reminded.");
  if (kind === "membership") {
    // Total = employee + employer contribution.
    data.totalContribution = new Decimal((data.eeContribution as string) ?? 0).plus((data.erContribution as string) ?? 0).toFixed(2);
  }
  return { parentId, data };
}

/** The payroll row's bank fields always mirror the one active bank record. */
async function syncBank(tx: Tx, companyId: string, employeeId: string, data: Data | null) {
  await tx.employee.update({
    where: { companyId_id: { companyId, id: employeeId } },
    data: {
      paymentMethod: (data?.paymentMethod as string) ?? null, bankName: (data?.bankName as string) ?? null,
      accountTitle: (data?.accountTitle as string) ?? null, accountNumber: (data?.accountNumber as string) ?? null,
    },
  });
  await markOpenRunStale(tx, companyId);
}

async function terminate(tx: Tx, companyId: string, employeeId: string, endDate: string) {
  const employee = await requireEmployee(tx, companyId, employeeId);
  if (employee.joiningDate && utcDate(endDate) < employee.joiningDate) throw fieldError("endDate", "Cannot be before the joining date.");
  await tx.employee.update({ where: { companyId_id: { companyId, id: employeeId } }, data: { status: "TERMINATED", leavingDate: utcDate(endDate) } });
  await markOpenRunStale(tx, companyId);
}

/** What saving a record changes elsewhere. */
async function apply(tx: Tx, companyId: string, employeeId: string, kind: string, id: string, data: Data) {
  if (kind === "emergency" && data.primary) {
    const others = await tx.hrRecord.findMany({ where: { companyId, employeeId, kind, id: { not: id } } });
    for (const other of others.filter((r) => (r.data as Data).primary)) {
      await tx.hrRecord.update({ where: { id: other.id }, data: { data: { ...(other.data as object), primary: false } } });
    }
  }
  if (kind === "termination") await terminate(tx, companyId, employeeId, data.endDate as string);
  if (kind === "policySwap") {
    const category = data.category as keyof typeof SWAP_COLUMN;
    const policy = await tx.hrLeavePolicy.findFirst({ where: { companyId, id: data.newPolicyId as string, category } });
    if (!policy) throw fieldError("newPolicyId", "Select a policy of this leave type.");
    const column = SWAP_COLUMN[category];
    const hr = await tx.hrEmployee.findUnique({ where: { companyId_employeeId: { companyId, employeeId } } });
    if (hr?.[column] === policy.id) throw fieldError("newPolicyId", "The employee already has this policy.");
    await tx.hrRecord.update({ where: { id }, data: { data: { ...data, oldPolicyId: hr?.[column] ?? null } as Prisma.InputJsonValue } });
    await tx.hrEmployee.upsert({
      where: { companyId_employeeId: { companyId, employeeId } },
      create: { companyId, employeeId, [column]: policy.id }, update: { [column]: policy.id },
    });
  }
}

export const recordsService = {
  list: (ctx: Ctx, employeeId: string, kind: string, money: boolean) =>
    withTenant(ctx.companyId, async (tx) => {
      const hidden = money ? [] : moneyKeys(kind, kindOf(kind));
      await requireEmployee(tx, ctx.companyId, employeeId);
      const rows = await tx.hrRecord.findMany({ where: { companyId: ctx.companyId, employeeId, kind }, orderBy: { createdAt: "desc" } });
      const files = await tx.hrFile.findMany({
        where: { companyId: ctx.companyId, ownerType: "record", ownerId: { in: rows.map((r) => r.id) } },
        select: { id: true, ownerId: true, name: true, size: true },
      });
      return rows.map((r) => ({
        ...Object.fromEntries(Object.entries(r.data as Data).filter(([key]) => !hidden.includes(key))), id: r.id, parentId: r.parentId, createdAt: r.createdAt, createdByName: r.createdByName,
        files: files.filter((f) => f.ownerId === r.id),
      }));
    }),

  create: (ctx: Ctx, employeeId: string, kind: string, body: unknown, money: boolean) =>
    withTenant(ctx.companyId, async (tx) => {
      const def = kindOf(kind);
      if (!money && (entered(body, moneyKeys(kind, def)) || def.fields.some((f) => f.type === "money" && f.required))) throw noMoney();
      const employee = await lockEmployee(tx, ctx.companyId, employeeId);
      const { parentId, data } = await validate(tx, ctx.companyId, employeeId, kind, def, body);
      if (kind === "bank") {
        const active = await tx.hrRecord.findMany({ where: { companyId: ctx.companyId, employeeId, kind } });
        for (const row of active) await tx.hrRecord.update({ where: { id: row.id }, data: { data: { ...(row.data as object), status: "Inactive" } } });
        data.status = "Active";
        await syncBank(tx, ctx.companyId, employeeId, data);
      }
      const row = await tx.hrRecord.create({
        data: { companyId: ctx.companyId, employeeId, kind, parentId, data: data as Prisma.InputJsonValue, createdByName: ctx.user.name },
      });
      await apply(tx, ctx.companyId, employeeId, kind, row.id, data);
      await audit(tx, ctx, "Created", `${def.label} of ${employee.code}`, `Added ${def.label.toLowerCase()}`);
      return { id: row.id };
    }),

  update: (ctx: Ctx, employeeId: string, kind: string, id: string, body: unknown, money: boolean) =>
    withTenant(ctx.companyId, async (tx) => {
      const def = kindOf(kind);
      if (def.immutable) throw AppError.conflict("This record cannot be edited.");
      const employee = await lockEmployee(tx, ctx.companyId, employeeId);
      const existing = await tx.hrRecord.findFirst({ where: { companyId: ctx.companyId, employeeId, kind, id } });
      if (!existing) throw AppError.notFound();
      let input = body;
      if (!money) {
        if (entered(body, moneyKeys(kind, def))) throw noMoney();
        // What they cannot see is left as it was.
        const kept = def.fields.filter((f) => f.type === "money").map((f) => [f.name, (existing.data as Data)[f.name]]).filter(([, value]) => value !== undefined);
        input = { ...(body as object), ...Object.fromEntries(kept) };
      }
      const { parentId, data } = await validate(tx, ctx.companyId, employeeId, kind, def, input);
      if (kind === "bank") {
        data.status = (existing.data as Data).status;
        if (data.status === "Active") await syncBank(tx, ctx.companyId, employeeId, data);
      }
      await tx.hrRecord.update({ where: { id }, data: { parentId: parentId ?? null, data: data as Prisma.InputJsonValue } });
      await apply(tx, ctx.companyId, employeeId, kind, id, data);
      await audit(tx, ctx, "Updated", `${def.label} of ${employee.code}`, `Updated ${def.label.toLowerCase()}`);
    }),

  remove: (ctx: Ctx, employeeId: string, kind: string, id: string) =>
    withTenant(ctx.companyId, async (tx) => {
      const def = kindOf(kind);
      const employee = await lockEmployee(tx, ctx.companyId, employeeId);
      const row = await tx.hrRecord.findFirst({ where: { companyId: ctx.companyId, employeeId, kind, id }, include: { _count: { select: { children: true } } } });
      if (!row) throw AppError.notFound();
      if (row._count.children) throw AppError.conflict("Delete the records linked to this one first.");
      const data = row.data as Data;
      if (kind === "bank" && data.status === "Active") await syncBank(tx, ctx.companyId, employeeId, null);
      // Removing a termination entered by mistake brings the employee back.
      if (kind === "termination" && employee.leavingDate?.toISOString().startsWith(data.endDate as string)) {
        await tx.employee.update({ where: { companyId_id: { companyId: ctx.companyId, id: employeeId } }, data: { status: "ACTIVE", leavingDate: null } });
        await markOpenRunStale(tx, ctx.companyId);
      }
      await removeFiles(tx, ctx.companyId, "record", id);
      await tx.hrRecord.delete({ where: { id } });
      await audit(tx, ctx, "Deleted", `${def.label} of ${employee.code}`, `Deleted ${def.label.toLowerCase()}`);
    }),
};
