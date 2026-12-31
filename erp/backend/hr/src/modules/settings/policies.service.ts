import { z } from "zod";
import { withTenant, type Tx } from "../../../../src/database/prisma";
import type { Prisma } from "../../../../src/generated/prisma/client";
import { audit } from "../../../../src/shared/audit";
import { AppError } from "../../../../src/shared/errors";
import type { Ctx } from "../../../../src/shared/http";
import { required } from "../../../../src/shared/validation";
import { fullName, lockCompany } from "../../shared/employee";
import { compact, schemaFrom } from "../../shared/fields";
import { addDays, addMonths, iso, utcDate } from "../../shared/time";
import { carryForwardPlan, LIVE } from "../leave/balance.service";
import { EXPENSE_TAG_FIELDS, EXPENSE_TYPE_FIELDS, HOLIDAY_FIELDS, LEAVE_POLICY_FIELDS, LEAVE_RULE_FIELDS, LOCATION_FIELDS } from "./settings.fields";

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use a time such as 09:00.");
const workPolicySchema = z.strictObject({
  name: required(80),
  type: z.enum(["FIXED", "FLEXIBLE"], "Select a type."),
  lateMarkMinutes: z.coerce.number().int().min(0).max(720).default(0),
  active: z.boolean().default(true),
  days: z.array(z.strictObject({ working: z.boolean(), start: time, end: time, breakMinutes: z.coerce.number().int().min(0).max(720) })).length(7),
});

const fieldError = (field: string, message: string) => AppError.badRequest(message, [{ field, message }]);

/** Days as typed, at most 366. Empty means no figure. */
const days = z.union([z.string(), z.number()]).transform((v) => String(v).trim())
  .pipe(z.string().regex(/^(\d{1,3}(\.\d{1,2})?)?$/, "Enter days such as 14 or 14.5.").refine((v) => Number(v) <= 366, "Cannot exceed 366 days."));
/** One row per year of service; the last row also covers the years after it. */
const serviceYears = z.array(z.strictObject({
  allowance: days.pipe(z.string().min(1, "Enter the allowance.")), carryForward: days.optional(), negativeCarryForward: days.optional(),
})).max(10).optional();
const locationSchema = schemaFrom(LOCATION_FIELDS).extend({ employeeIds: z.array(z.uuid()).max(2000).default([]) });
const leavePolicySchema = schemaFrom([...LEAVE_POLICY_FIELDS, ...LEAVE_RULE_FIELDS]).extend({ years: serviceYears });

/** A simple settings table: list, create, update and delete, each audited. */
export interface Resource {
  label: string;
  schema: z.ZodType<Record<string, unknown>>;
  list: (tx: Tx, companyId: string) => Promise<unknown[]>;
  /** Validated input to database columns; may refuse it. */
  data: (tx: Tx, companyId: string, input: Record<string, unknown>) => Promise<Record<string, unknown>>;
  delegate: (tx: Tx) => Tx["hrWorkPolicy"];
}

const delegate = (model: unknown) => model as Tx["hrWorkPolicy"];
const nameKey = (name: unknown) => String(name).toLowerCase();
const parsed = (schema: z.ZodType<Record<string, unknown>>) => schema;

export const RESOURCES: Record<string, Resource> = {
  "work-policies": {
    label: "work policy",
    schema: parsed(workPolicySchema),
    delegate: (tx) => tx.hrWorkPolicy,
    list: async (tx, companyId) =>
      (await tx.hrWorkPolicy.findMany({ where: { companyId }, include: { _count: { select: { employees: true } } }, orderBy: { name: "asc" } }))
        .map(({ _count, ...r }) => ({ ...r, employees: _count.employees })),
    data: async (_tx, _companyId, v) => ({ ...v, nameKey: nameKey(v.name), days: v.days as Prisma.InputJsonValue }),
  },
  "leave-policies": {
    label: "leave policy",
    schema: parsed(leavePolicySchema),
    delegate: (tx) => delegate(tx.hrLeavePolicy),
    list: async (tx, companyId) =>
      (await tx.hrLeavePolicy.findMany({ where: { companyId }, orderBy: [{ category: "asc" }, { name: "asc" }] }))
        .map(({ rules, allowance, ...r }) => ({ ...(rules as object), ...r, allowance: allowance.toFixed(2) })),
    data: async (_tx, _companyId, v) => {
      if (Number(v.allowance) > 366) throw fieldError("allowance", "Cannot exceed 366 days.");
      if (v.progressive && !(v.years as unknown[] | undefined)?.length) throw fieldError("progressive", "Add the allowance of at least the first year of service.");
      if (v.lifetimeLimit && !v.lifetimeCount) throw fieldError("lifetimeCount", "Enter the limit.");
      if (v.limitScope === "Group" && !v.limitGroup) throw fieldError("limitGroup", "Name the group that shares this limit.");
      const columns = ["category", "name", "policyCode", "allowance", "countBasis", "active", "overBooking", "hrOnly", "allowDuringProbation", "description"];
      const all = compact(v);
      return {
        ...Object.fromEntries(columns.map((key) => [key, all[key] ?? null])),
        nameKey: nameKey(v.name),
        rules: Object.fromEntries(Object.entries(all).filter(([key]) => !columns.includes(key))) as Prisma.InputJsonValue,
      };
    },
  },
  holidays: {
    label: "public holiday",
    schema: parsed(schemaFrom(HOLIDAY_FIELDS)),
    delegate: (tx) => delegate(tx.hrHoliday),
    list: async (tx, companyId) =>
      (await tx.hrHoliday.findMany({ where: { companyId }, include: { calendar: { select: { name: true } } }, orderBy: { fromDate: "desc" } }))
        .map(({ calendar, ...r }) => ({ ...r, calendar: calendar.name, fromDate: iso(r.fromDate), toDate: iso(r.toDate) })),
    data: async (tx, companyId, v) => {
      if (String(v.toDate) < String(v.fromDate)) throw fieldError("toDate", "Cannot be before the from date.");
      if (!(await tx.hrListValue.count({ where: { companyId, id: String(v.calendarId), list: "calendar" } }))) throw fieldError("calendarId", "Select a calendar.");
      return { calendarId: v.calendarId, name: v.name, fromDate: utcDate(String(v.fromDate)), toDate: utcDate(String(v.toDate)) };
    },
  },
  locations: {
    label: "attendance location",
    schema: parsed(locationSchema),
    delegate: (tx) => delegate(tx.hrLocation),
    list: async (tx, companyId) =>
      (await tx.hrLocation.findMany({ where: { companyId }, orderBy: { name: "asc" } }))
        .map((r) => ({ ...r, radius: String(r.radius), latitude: r.latitude.toString(), longitude: r.longitude.toString() })),
    data: async (tx, companyId, v) => {
      const employeeIds = [...new Set(v.employeeIds as string[])];
      if (employeeIds.length !== (await tx.employee.count({ where: { companyId, id: { in: employeeIds } } }))) {
        throw fieldError("employeeIds", "Select employees from the list.");
      }
      const coordinate = (field: "latitude" | "longitude", limit: number) => {
        const text = String(v[field]);
        if (!/^-?\d{1,3}(\.\d{1,8})?$/.test(text) || Math.abs(Number(text)) > limit) throw fieldError(field, `Enter a number from -${limit} to ${limit}.`);
        return Number(text).toFixed(6);
      };
      return { name: v.name, nameKey: nameKey(v.name), radius: Number(v.radius), latitude: coordinate("latitude", 90), longitude: coordinate("longitude", 180), description: v.description ?? null, employeeIds };
    },
  },
  "expense-types": {
    label: "expense type",
    schema: parsed(schemaFrom(EXPENSE_TYPE_FIELDS)),
    delegate: (tx) => delegate(tx.hrExpenseType),
    list: (tx, companyId) => tx.hrExpenseType.findMany({ where: { companyId }, include: { tags: { orderBy: { name: "asc" } } }, orderBy: { name: "asc" } }),
    data: async (_tx, _companyId, v) => ({ name: v.name, nameKey: nameKey(v.name), description: v.description ?? null, active: v.active }),
  },
  "expense-tags": {
    label: "expense tag",
    schema: parsed(schemaFrom(EXPENSE_TAG_FIELDS)),
    delegate: (tx) => delegate(tx.hrExpenseTag),
    list: async (tx, companyId) =>
      (await tx.hrExpenseTag.findMany({ where: { companyId }, include: { type: { select: { name: true } } }, orderBy: [{ type: { name: "asc" } }, { name: "asc" }] }))
        .map(({ type, ...r }) => ({ ...r, type: type.name })),
    data: async (tx, companyId, v) => {
      if (!(await tx.hrExpenseType.count({ where: { companyId, id: String(v.typeId) } }))) throw fieldError("typeId", "Select an expense type.");
      return { typeId: v.typeId, name: v.name, nameKey: nameKey(v.name), detail: v.detail ?? null };
    },
  },
};

export const resourceService = {
  list: (ctx: Ctx, resource: Resource) => withTenant(ctx.companyId, (tx) => resource.list(tx, ctx.companyId)),
  create: (ctx: Ctx, resource: Resource, input: Record<string, unknown>) =>
    withTenant(ctx.companyId, async (tx) => {
      const data = await resource.data(tx, ctx.companyId, input);
      const row = await resource.delegate(tx).create({ data: { ...data, companyId: ctx.companyId } as never });
      await audit(tx, ctx, "Created", `${resource.label} ${String(input.name)}`, `Added ${resource.label}`);
      return { id: row.id };
    }),
  update: (ctx: Ctx, resource: Resource, id: string, input: Record<string, unknown>) =>
    withTenant(ctx.companyId, async (tx) => {
      const table = resource.delegate(tx);
      if (!(await table.findFirst({ where: { companyId: ctx.companyId, id } }))) throw AppError.notFound();
      await table.update({ where: { id }, data: (await resource.data(tx, ctx.companyId, input)) as never });
      await audit(tx, ctx, "Updated", `${resource.label} ${String(input.name)}`, `Updated ${resource.label}`);
    }),
  /** The database refuses to delete what is still in use. */
  remove: (ctx: Ctx, resource: Resource, id: string) =>
    withTenant(ctx.companyId, async (tx) => {
      const deleted = await resource.delegate(tx).deleteMany({ where: { companyId: ctx.companyId, id } });
      if (!deleted.count) throw AppError.notFound();
      await audit(tx, ctx, "Deleted", resource.label, `Deleted ${resource.label}`);
    }),
};

export const assignSchema = z.strictObject({ employeeIds: z.array(z.uuid()).min(1, "Select at least one employee.").max(2000) });

/** Which work policy each active employee is on, and putting several on one at once. */
export const assignmentService = {
  list: (ctx: Ctx) =>
    withTenant(ctx.companyId, async (tx) =>
      (await tx.employee.findMany({
        where: { companyId: ctx.companyId, status: "ACTIVE" }, orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
        select: { id: true, code: true, firstName: true, lastName: true, hr: { select: { workPolicyId: true } } },
      })).map((e) => ({ id: e.id, code: e.code, name: fullName(e), workPolicyId: e.hr?.workPolicyId ?? null }))),

  assign: (ctx: Ctx, workPolicyId: string, chosen: string[]) =>
    withTenant(ctx.companyId, async (tx) => {
      const companyId = ctx.companyId;
      const policy = await tx.hrWorkPolicy.findFirst({ where: { companyId, id: workPolicyId }, select: { name: true } });
      if (!policy) throw AppError.notFound("Work policy not found.");
      const employeeIds = [...new Set(chosen)];
      if (employeeIds.length !== (await tx.employee.count({ where: { companyId, id: { in: employeeIds } } }))) {
        throw fieldError("employeeIds", "Select employees from the list.");
      }
      await tx.hrEmployee.createMany({ data: employeeIds.map((employeeId) => ({ companyId, employeeId, workPolicyId })), skipDuplicates: true });
      await tx.hrEmployee.updateMany({ where: { companyId, employeeId: { in: employeeIds } }, data: { workPolicyId } });
      await audit(tx, ctx, "Updated", `work policy ${policy.name}`, `Assigned the policy to ${employeeIds.length} employee(s)`);
      return { assigned: employeeIds.length };
    }),
};

export const periodSchema = z.strictObject({ startDate: z.iso.date("Use a valid date.") });
export const finishSchema = z.strictObject({
  holidaysPosted: z.literal(true, "Confirm that holidays are posted."),
  adjustmentsPosted: z.literal(true, "Confirm that adjustments are posted."),
  /** Needed when days would be carried into the next period. */
  carryForwardConfirmed: z.boolean().default(false),
});

async function period(tx: Tx, companyId: string, id: string) {
  const row = await tx.hrLeavePeriod.findFirst({ where: { companyId, id } });
  if (!row) throw AppError.notFound("Leave period not found.");
  return row;
}

export const periodService = {
  list: (ctx: Ctx) =>
    withTenant(ctx.companyId, async (tx) =>
      (await tx.hrLeavePeriod.findMany({ where: { companyId: ctx.companyId }, orderBy: { startDate: "desc" } }))
        .map((p) => ({ ...p, startDate: iso(p.startDate), endDate: iso(p.endDate) }))),

  /** A period is a year from its start and may not overlap another. */
  create: (ctx: Ctx, startDate: string) =>
    withTenant(ctx.companyId, async (tx) => {
      const companyId = ctx.companyId;
      const endDate = addDays(addMonths(startDate, 12), -1);
      // Two periods added at once would each see no overlap.
      await lockCompany(tx, companyId);
      if (await tx.hrLeavePeriod.count({ where: { companyId, startDate: { lte: utcDate(endDate) }, endDate: { gte: utcDate(startDate) } } })) {
        throw fieldError("startDate", "This overlaps another leave period.");
      }
      await tx.hrLeavePeriod.create({ data: { companyId, startDate: utcDate(startDate), endDate: utcDate(endDate) } });
      await audit(tx, ctx, "Created", "leave period", `Added the period starting ${startDate}`);
    }),

  activate: (ctx: Ctx, id: string) =>
    withTenant(ctx.companyId, async (tx) => {
      const row = await period(tx, ctx.companyId, id);
      if (row.status === "FINISHED") throw AppError.conflict("A finished period cannot be activated.");
      await tx.hrLeavePeriod.updateMany({ where: { companyId: ctx.companyId, status: "ACTIVE" }, data: { status: "OPEN" } });
      await tx.hrLeavePeriod.update({ where: { id }, data: { status: "ACTIVE" } });
      await audit(tx, ctx, "Action", "leave period", `Activated the period starting ${iso(row.startDate)}`);
    }),

  /** What finishing would carry forward, to be checked before anything is posted. */
  carryForward: (ctx: Ctx, id: string) =>
    withTenant(ctx.companyId, async (tx) => {
      const plan = await carryForwardPlan(tx, ctx.companyId, await period(tx, ctx.companyId, id));
      return {
        next: plan.next ? { startDate: iso(plan.next.startDate), endDate: iso(plan.next.endDate) } : null,
        earlierUnfinished: plan.earlier > 0,
        rows: plan.rows.map((r) => ({ ...r, id: `${r.employeeId}:${r.category}`, closing: r.closing.toFixed(2), carried: r.carried.toFixed(2) })),
      };
    }),

  /** Cannot be undone. Carried days are posted into the next period, once. */
  finish: (ctx: Ctx, id: string, carryForwardConfirmed: boolean) =>
    withTenant(ctx.companyId, async (tx) => {
      // Waits for bookings in progress, so none is left pending in a finished period.
      await tx.$queryRaw`SELECT "id" FROM "hr_leave_periods" WHERE "companyId" = ${ctx.companyId}::uuid AND "id" = ${id}::uuid FOR UPDATE`;
      const row = await period(tx, ctx.companyId, id);
      if (row.status === "FINISHED") throw AppError.conflict("This period is already finished.");
      const pending = await tx.hrLeave.count({ where: { companyId: ctx.companyId, periodId: id, status: "PENDING" } });
      if (pending) throw AppError.conflict(`Approve or reject the ${pending} pending leave request(s) first.`);
      const { earlier, next, rows } = await carryForwardPlan(tx, ctx.companyId, row);
      if (rows.length) {
        if (earlier) throw AppError.conflict("Finish the earlier leave period first, so its carried days are counted here.");
        if (!next) throw AppError.conflict("Add the next leave period first, so the carried days have somewhere to go.");
        if (!carryForwardConfirmed) throw AppError.conflict("Check the days to be carried forward and confirm them.");
        await tx.hrLeaveAdjustment.createMany({
          data: rows.map((r) => ({
            companyId: ctx.companyId, employeeId: r.employeeId, periodId: next.id, category: r.category, kind: "CARRY_FORWARD" as const,
            allowance: r.carried.toFixed(2), balanceBefore: r.closing.toFixed(2), date: next.startDate,
            expiresOn: r.expiresOn ? utcDate(r.expiresOn) : null,
            reason: `Carried from ${iso(row.startDate)} to ${iso(row.endDate)}`, createdByName: ctx.user.name,
          })),
        });
      }
      await tx.hrLeavePeriod.update({ where: { id }, data: { status: "FINISHED" } });
      await audit(tx, ctx, "Action", "leave period", `Finished the period starting ${iso(row.startDate)}; carried ${rows.length} balance(s) forward`);
      return { carried: rows.length };
    }),

  remove: (ctx: Ctx, id: string) =>
    withTenant(ctx.companyId, async (tx) => {
      const row = await period(tx, ctx.companyId, id);
      if (row.status !== "OPEN") throw AppError.conflict("Only a period that is neither active nor finished can be deleted.");
      if (await tx.hrLeave.count({ where: { companyId: ctx.companyId, periodId: id, status: { in: LIVE } } })) {
        throw AppError.conflict("Leave has been booked in this period.");
      }
      await tx.hrLeavePeriod.delete({ where: { id } });
      await audit(tx, ctx, "Deleted", "leave period", `Deleted the period starting ${iso(row.startDate)}`);
    }),
};
