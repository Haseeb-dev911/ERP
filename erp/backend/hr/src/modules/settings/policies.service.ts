import { z } from "zod";
import { withTenant, type Tx } from "../../../../src/database/prisma";
import type { Prisma } from "../../../../src/generated/prisma/client";
import { audit } from "../../../../src/shared/audit";
import { AppError } from "../../../../src/shared/errors";
import type { Ctx } from "../../../../src/shared/http";
import { required } from "../../../../src/shared/validation";
import { lockCompany } from "../../shared/employee";
import { compact, schemaFrom } from "../../shared/fields";
import { addDays, addMonths, iso, utcDate } from "../../shared/time";
import { LIVE } from "../leave/leave.service";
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
    schema: parsed(schemaFrom([...LEAVE_POLICY_FIELDS, ...LEAVE_RULE_FIELDS])),
    delegate: (tx) => delegate(tx.hrLeavePolicy),
    list: async (tx, companyId) =>
      (await tx.hrLeavePolicy.findMany({ where: { companyId }, orderBy: [{ category: "asc" }, { name: "asc" }] }))
        .map(({ rules, allowance, ...r }) => ({ ...(rules as object), ...r, allowance: allowance.toFixed(2) })),
    data: async (_tx, _companyId, v) => {
      if (Number(v.allowance) > 366) throw fieldError("allowance", "Cannot exceed 366 days.");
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
    schema: parsed(schemaFrom(LOCATION_FIELDS)),
    delegate: (tx) => delegate(tx.hrLocation),
    list: async (tx, companyId) =>
      (await tx.hrLocation.findMany({ where: { companyId }, orderBy: { name: "asc" } }))
        .map((r) => ({ ...r, radius: String(r.radius), latitude: r.latitude.toString(), longitude: r.longitude.toString() })),
    data: async (_tx, _companyId, v) => {
      const coordinate = (field: "latitude" | "longitude", limit: number) => {
        const text = String(v[field]);
        if (!/^-?\d{1,3}(\.\d{1,8})?$/.test(text) || Math.abs(Number(text)) > limit) throw fieldError(field, `Enter a number from -${limit} to ${limit}.`);
        return Number(text).toFixed(6);
      };
      return { name: v.name, nameKey: nameKey(v.name), radius: Number(v.radius), latitude: coordinate("latitude", 90), longitude: coordinate("longitude", 180), description: v.description ?? null };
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

export const periodSchema = z.strictObject({ startDate: z.iso.date("Use a valid date.") });
export const finishSchema = z.strictObject({
  holidaysPosted: z.literal(true, "Confirm that holidays are posted."),
  adjustmentsPosted: z.literal(true, "Confirm that adjustments are posted."),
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

  /** Cannot be undone. Nothing is carried forward automatically. */
  finish: (ctx: Ctx, id: string) =>
    withTenant(ctx.companyId, async (tx) => {
      // Waits for bookings in progress, so none is left pending in a finished period.
      await tx.$queryRaw`SELECT "id" FROM "hr_leave_periods" WHERE "companyId" = ${ctx.companyId}::uuid AND "id" = ${id}::uuid FOR UPDATE`;
      const row = await period(tx, ctx.companyId, id);
      if (row.status === "FINISHED") throw AppError.conflict("This period is already finished.");
      const pending = await tx.hrLeave.count({ where: { companyId: ctx.companyId, periodId: id, status: "PENDING" } });
      if (pending) throw AppError.conflict(`Approve or reject the ${pending} pending leave request(s) first.`);
      await tx.hrLeavePeriod.update({ where: { id }, data: { status: "FINISHED" } });
      await audit(tx, ctx, "Action", "leave period", `Finished the period starting ${iso(row.startDate)}`);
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
