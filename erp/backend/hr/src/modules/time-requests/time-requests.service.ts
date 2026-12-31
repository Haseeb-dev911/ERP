import { Decimal } from "decimal.js";
import { z } from "zod";
import { withTenant, type Tx } from "../../../../src/database/prisma";
import { audit } from "../../../../src/shared/audit";
import { AppError } from "../../../../src/shared/errors";
import type { Ctx } from "../../../../src/shared/http";
import { optional } from "../../../../src/shared/validation";
import { fullName, lockEmployee } from "../../shared/employee";
import { deliver, notify, type Outgoing } from "../../shared/notify";
import { assertNotSelf } from "../../shared/self";
import { getSettings } from "../../shared/settings";
import { addMonths, duration, iso, localParts, utcDate } from "../../shared/time";
import { attendanceService } from "../attendance/attendance.service";

/** TOIL (days earned, later taken as leave) and overtime (hours requested and approved). */
export type Kind = "toil" | "overtime";

const day = z.iso.date("Use a valid date.");
const base = { employeeId: z.uuid("Select an employee."), fromDate: day, toDate: day, detail: optional(500) };
const ordered = (v: { fromDate: string; toDate: string }) => v.toDate >= v.fromDate;
const order = { path: ["toDate"], message: "Cannot be before the from date." };
const hours = z.coerce.number("Enter a whole number.").int("Enter a whole number.").min(0).max(744);
const quarter = z.coerce.number().refine((v) => [0, 15, 30, 45].includes(v), "Choose 00, 15, 30 or 45.");
const blank = <T extends z.ZodType>(schema: T) => z.preprocess((v) => (v === "" || v === null ? undefined : v), schema.optional());

export const toilSchema = z.strictObject({
  ...base,
  allowance: z.union([z.string(), z.number()]).transform(String)
    .pipe(z.string().trim().regex(/^\d{1,2}(\.\d{1,2})?$/, "Enter days such as 1 or 0.5."))
    .refine((v) => Number(v) > 0, "Must be more than zero."),
}).refine(ordered, order);

export const overtimeSchema = z.strictObject({
  ...base, requestedHours: hours, requestedMinutes: quarter, approvedHours: blank(hours), approvedMinutes: blank(quarter),
}).refine(ordered, order).refine((v) => v.requestedHours * 60 + v.requestedMinutes > 0, { path: ["requestedHours"], message: "Enter the time worked." });

export const approveOvertimeSchema = z.strictObject({ approvedHours: blank(hours), approvedMinutes: blank(quarter) });

type Toil = z.output<typeof toilSchema>;
type Overtime = z.output<typeof overtimeSchema>;

const table = (tx: Tx, kind: Kind) => (kind === "toil" ? tx.hrToil : tx.hrOvertime) as Tx["hrToil"];
const noun = { toil: "TOIL", overtime: "overtime" };
const minutes = (h?: number, m?: number) => (h === undefined && m === undefined ? null : (h ?? 0) * 60 + (m ?? 0));

/** Writing one's own approved figure would be approving it. */
async function assertMayEnter(tx: Tx, ctx: Ctx, kind: Kind, input: Toil | Overtime) {
  const o = input as Overtime;
  if (kind === "overtime" && (o.approvedHours !== undefined || o.approvedMinutes !== undefined)) await assertNotSelf(tx, ctx, input.employeeId);
}

function values(kind: Kind, input: Toil | Overtime) {
  const common = { employeeId: input.employeeId, fromDate: utcDate(input.fromDate), toDate: utcDate(input.toDate), detail: input.detail };
  if (kind === "toil") return { ...common, allowance: (input as Toil).allowance };
  const o = input as Overtime;
  return { ...common, requestedMinutes: o.requestedHours * 60 + o.requestedMinutes, approvedMinutes: minutes(o.approvedHours, o.approvedMinutes) };
}

async function find(tx: Tx, kind: Kind, companyId: string, id: string) {
  const row = await table(tx, kind).findFirst({ where: { companyId, id } });
  if (!row) throw AppError.notFound();
  return row;
}

/** Locks the employee, then reads the entry again so it is decided once. */
async function locked(tx: Tx, kind: Kind, companyId: string, id: string) {
  const employee = await lockEmployee(tx, companyId, (await find(tx, kind, companyId, id)).employeeId);
  return { employee, row: await find(tx, kind, companyId, id) };
}

export const timeRequestsService = {
  list: (ctx: Ctx, kind: Kind, employeeIds?: string[]) =>
    withTenant(ctx.companyId, async (tx) => {
      const include = { employee: attendanceService.person };
      const where = { companyId: ctx.companyId, ...(employeeIds ? { employeeId: { in: employeeIds } } : {}) };
      // The day it was entered, on the company's calendar.
      const { timeZone } = await getSettings(tx, ctx.companyId);
      if (kind === "toil") {
        return (await tx.hrToil.findMany({
          where, include: { ...include, leaves: { where: { status: { in: ["PENDING", "APPROVED"] } }, select: { units: true } } }, orderBy: { createdAt: "desc" }, take: 2000,
        })).map(({ employee, leaves, ...r }) => ({
          ...r, ...attendanceService.who(employee), allowance: r.allowance.toFixed(2),
          consumed: leaves.reduce((s, l) => s.plus(l.units.toString()), new Decimal(0)).toFixed(2),
          fromDate: iso(r.fromDate), toDate: iso(r.toDate), entryDate: localParts(r.createdAt, timeZone).date, expiresOn: r.expiresOn ? iso(r.expiresOn) : "",
        }));
      }
      return (await tx.hrOvertime.findMany({ where, include, orderBy: { createdAt: "desc" }, take: 2000 })).map(({ employee, ...r }) => ({
        ...r, ...attendanceService.who(employee), fromDate: iso(r.fromDate), toDate: iso(r.toDate), entryDate: localParts(r.createdAt, timeZone).date,
        requested: duration(r.requestedMinutes), approved: r.approvedMinutes === null ? "" : duration(r.approvedMinutes),
        requestedHours: Math.floor(r.requestedMinutes / 60), requestedMins: r.requestedMinutes % 60,
      }));
    }),

  async create(ctx: Ctx, kind: Kind, input: Toil | Overtime) {
    let mail: Outgoing[] = [];
    const id = await withTenant(ctx.companyId, async (tx) => {
      const employee = await lockEmployee(tx, ctx.companyId, input.employeeId);
      await assertMayEnter(tx, ctx, kind, input);
      const row = await table(tx, kind).create({ data: { ...(values(kind, input) as { employeeId: string; fromDate: Date; toDate: Date; allowance: string }), companyId: ctx.companyId } });
      await audit(tx, ctx, "Created", `${noun[kind]} of ${employee.code}`, `Added ${noun[kind]} for ${input.fromDate}`);
      mail = await notify(tx, ctx.companyId, {
        to: { approversOf: employee.id, otherwise: "time.approve" }, template: "timeRequest", key: `${kind}:${row.id}:requested`,
        values: { employee_name: fullName(employee), request_type: noun[kind], from_date: input.fromDate, to_date: input.toDate }, actorId: ctx.user.id,
      });
      return row.id;
    });
    await deliver(ctx.companyId, mail);
    return { id };
  },

  update: (ctx: Ctx, kind: Kind, id: string, input: Toil | Overtime) =>
    withTenant(ctx.companyId, async (tx) => {
      const { employee, row } = await locked(tx, kind, ctx.companyId, id);
      if (row.status !== "PENDING") throw AppError.conflict("Only a pending entry can be edited.");
      if (row.employeeId !== input.employeeId) throw AppError.conflict("The employee cannot be changed. Delete this entry and add another.");
      await assertMayEnter(tx, ctx, kind, input);
      await table(tx, kind).update({ where: { id }, data: values(kind, input) });
      await audit(tx, ctx, "Updated", `${noun[kind]} of ${employee.code}`, `Edited ${noun[kind]}`);
    }),

  async decide(ctx: Ctx, kind: Kind, id: string, status: "APPROVED" | "REJECTED", approved?: z.output<typeof approveOvertimeSchema>) {
    let mail: Outgoing[] = [];
    await withTenant(ctx.companyId, async (tx) => {
      const companyId = ctx.companyId;
      const { employee, row } = await locked(tx, kind, companyId, id);
      if (row.status !== "PENDING") throw AppError.conflict(`This entry is already ${row.status.toLowerCase()}.`);
      await assertNotSelf(tx, ctx, row.employeeId);
      const decided = { status, decidedByName: ctx.user.name, decidedAt: new Date() };
      if (kind === "toil") {
        const months = (await getSettings(tx, companyId)).toilExpiryMonths;
        await tx.hrToil.update({
          where: { id },
          data: { ...decided, expiresOn: status === "APPROVED" && months ? utcDate(addMonths(iso(row.toDate), months)) : null },
        });
      } else {
        const entry = await tx.hrOvertime.findFirstOrThrow({ where: { companyId, id } });
        // Approving without a figure approves what was requested.
        const approvedMinutes = status === "APPROVED" ? (minutes(approved?.approvedHours, approved?.approvedMinutes) ?? entry.approvedMinutes ?? entry.requestedMinutes) : null;
        await tx.hrOvertime.update({ where: { id }, data: { ...decided, approvedMinutes } });
      }
      await audit(tx, ctx, "Action", `${noun[kind]} of ${employee.code}`, `${status === "APPROVED" ? "Approved" : "Rejected"} ${noun[kind]}`);
      mail = await notify(tx, ctx.companyId, {
        to: { employeeIds: [row.employeeId] }, template: "timeDecision", key: `${kind}:${id}:${status}`, actorId: ctx.user.id,
        values: { request_type: noun[kind], from_date: iso(row.fromDate), to_date: iso(row.toDate), request_status: status.toLowerCase() },
      });
    });
    await deliver(ctx.companyId, mail);
  },

  remove: (ctx: Ctx, kind: Kind, id: string) =>
    withTenant(ctx.companyId, async (tx) => {
      const { employee } = await locked(tx, kind, ctx.companyId, id);
      if (kind === "toil" && (await tx.hrLeave.count({ where: { companyId: ctx.companyId, toilId: id } }))) {
        throw AppError.conflict("Leave has been booked against this TOIL, so it is kept.");
      }
      await table(tx, kind).delete({ where: { id } });
      await audit(tx, ctx, "Deleted", `${noun[kind]} of ${employee.code}`, `Deleted ${noun[kind]} of ${fullName(employee)}`);
    }),
};
