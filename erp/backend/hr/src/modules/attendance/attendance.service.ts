import { z } from "zod";
import { isoDate, readSheet, uploadSchema, workbook } from "../../../../payroll/src/shared/sheet";
import { withTenant, type Tx } from "../../../../src/database/prisma";
import type { HrAttendance } from "../../../../src/generated/prisma/client";
import { audit } from "../../../../src/shared/audit";
import { AppError } from "../../../../src/shared/errors";
import type { Ctx } from "../../../../src/shared/http";
import { optional } from "../../../../src/shared/validation";
import { fullName, lockEmployee } from "../../shared/employee";
import { getSettings, type Settings } from "../../shared/settings";
import { duration, iso, localParts, today, utcDate, weekday, zonedToUtc } from "../../shared/time";
import { lateBy, MAX_SHIFT_MS, workedMinutes } from "./attendance.calc";

const day = z.iso.date("Use a valid date.");
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use a time such as 09:00.");
const blank = <T extends z.ZodType>(schema: T) => z.preprocess((v) => (v === "" ? undefined : v), schema.optional());

export const clockInSchema = z.strictObject({
  employeeIds: z.array(z.uuid()).min(1, "Select at least one employee.").max(500),
  date: blank(day), time: blank(time), note: optional(300),
});
export const clockOutSchema = z.strictObject({ ids: z.array(z.uuid()).min(1, "Select at least one record.").max(500), date: blank(day), time: blank(time) });
export const recordSchema = z.strictObject({
  employeeId: z.uuid("Select an employee."), inDate: day, inTime: time, outDate: day, outTime: time, note: optional(300),
});
export const attendanceImportSchema = uploadSchema.extend({ validateOnly: z.boolean().default(false) });
export const rangeQuery = z.object({ from: day.optional(), to: day.optional(), employeeId: z.uuid().optional() });

type Employee = Awaited<ReturnType<typeof lockEmployee>>;
const NOW_SLACK = 5 * 60_000;

/** A typed date and time on the company's clocks, or now. */
function instant(input: { date?: string; time?: string }, timeZone: string) {
  if (!input.date && !input.time) return new Date();
  if (!input.date || !input.time) throw AppError.badRequest("Enter both the date and the time, or neither.", [{ field: input.date ? "time" : "date", message: "Required." }]);
  return zonedToUtc(input.date, input.time, timeZone);
}

function assertUnlocked(date: string, settings: Settings) {
  if (settings.attendance.lockDate && date <= settings.attendance.lockDate) {
    throw AppError.conflict(`Attendance up to ${settings.attendance.lockDate} is locked.`);
  }
}

/** Only the first shift of a day can be late, so the day is re-marked whenever its records change. */
async function remark(tx: Tx, companyId: string, employee: Employee, date: string, timeZone: string) {
  const rows = await tx.hrAttendance.findMany({ where: { companyId, employeeId: employee.id, date: utcDate(date) }, orderBy: { inAt: "asc" } });
  if (!rows.length) return;
  const workPolicyId = employee.hr?.workPolicyId;
  const policy = workPolicyId ? await tx.hrWorkPolicy.findFirst({ where: { companyId, id: workPolicyId } }) : null;
  const shift = policy?.type === "FIXED" ? (policy.days as { working: boolean; start: string }[])[weekday(date)] : undefined;
  // Approved leave covering the start of the day excuses a late arrival.
  const excused = await tx.hrLeave.count({
    where: {
      companyId, employeeId: employee.id, status: "APPROVED", fromDate: { lte: utcDate(date) }, toDate: { gte: utcDate(date) },
      NOT: [{ fromDate: utcDate(date), fromHalf: "SECOND" }],
    },
  });
  for (const [i, row] of rows.entries()) {
    const late = i === 0 && policy && shift?.working && !excused ? lateBy(localParts(row.inAt, timeZone).minutes, shift.start, policy.lateMarkMinutes) : 0;
    if (late !== row.lateMinutes) await tx.hrAttendance.update({ where: { id: row.id }, data: { lateMinutes: late } });
  }
}

/** The rules every new or edited shift must meet. */
async function check(tx: Tx, companyId: string, employee: Employee, inAt: Date, outAt: Date | null, settings: Settings, exceptId?: string) {
  const name = `${employee.code} ${fullName(employee)}`;
  const date = localParts(inAt, settings.timeZone).date;
  assertUnlocked(date, settings);
  if (inAt.getTime() > Date.now() + NOW_SLACK || (outAt && outAt.getTime() > Date.now() + NOW_SLACK)) {
    throw AppError.conflict("Attendance cannot be recorded in the future.");
  }
  if (!employee.joiningDate) throw AppError.conflict(`${name} has no joining date. Set it on the Employment tab before recording attendance.`);
  if (date < iso(employee.joiningDate) || (employee.leavingDate && date > iso(employee.leavingDate))) {
    throw AppError.conflict(`${name} was not employed on ${date}.`);
  }
  if (outAt && outAt <= inAt) throw AppError.conflict("Clock-out must be after clock-in.");
  if (outAt && outAt.getTime() - inAt.getTime() > MAX_SHIFT_MS) throw AppError.conflict("A shift cannot be longer than 24 hours.");
  const clash = await tx.hrAttendance.findFirst({
    where: {
      companyId, employeeId: employee.id, ...(exceptId ? { id: { not: exceptId } } : {}),
      ...(outAt ? { inAt: { lt: outAt } } : {}),
      OR: [{ outAt: null }, { outAt: { gt: inAt } }],
    },
  });
  if (clash) throw AppError.conflict(clash.outAt ? `${name} already has a shift in this time.` : `${name} is already clocked in.`);
  return date;
}

async function addShift(
  tx: Tx, ctx: Ctx, employee: Employee, settings: Settings,
  { inAt, outAt, source, note }: { inAt: Date; outAt: Date | null; source: string; note: string | null },
) {
  const companyId = ctx.companyId;
  const date = await check(tx, companyId, employee, inAt, outAt, settings);
  const row = await tx.hrAttendance.create({
    data: {
      companyId, employeeId: employee.id, date: utcDate(date), inAt, inBy: ctx.user.name, inSource: source, note,
      ...(outAt ? { outAt, outBy: ctx.user.name, outSource: source } : {}),
    },
  });
  await remark(tx, companyId, employee, date, settings.timeZone);
  return row;
}

const view = <T extends HrAttendance>(row: T, timeZone: string) => {
  const inAt = localParts(row.inAt, timeZone);
  const out = row.outAt ? localParts(row.outAt, timeZone) : null;
  const worked = workedMinutes(row.inAt, row.outAt);
  const missing = !row.outAt && Date.now() - row.inAt.getTime() > MAX_SHIFT_MS;
  return {
    id: row.id, employeeId: row.employeeId, date: iso(row.date), inDate: inAt.date, inTime: inAt.time, inBy: row.inBy, inSource: row.inSource,
    outDate: out?.date ?? "", outTime: out?.time ?? "", outBy: row.outBy, outSource: row.outSource, note: row.note,
    lateMinutes: row.lateMinutes, workedMinutes: worked, totalHours: worked === null ? "" : duration(worked),
    status: missing ? "Missing clock-out" : row.lateMinutes ? `Late Arrival (${duration(row.lateMinutes)})` : row.outAt ? "Present" : "Clocked In",
  };
};

const person = { select: { code: true, firstName: true, lastName: true, departmentId: true, department: { select: { name: true } }, hr: { select: { teamId: true, team: { select: { name: true } } } } } } as const;
const who = (e: { code: string; firstName: string; lastName: string | null; departmentId: string | null; department: { name: string } | null; hr: { teamId: string | null; team: { name: string } | null } | null }) =>
  ({ code: e.code, employee: fullName(e), department: e.department?.name ?? "", departmentId: e.departmentId, team: e.hr?.team?.name ?? "", teamId: e.hr?.teamId ?? null });

export const attendanceService = {
  view,
  person,
  who,

  /** Who can be clocked in (not in now) and who can be clocked out (open shifts). */
  board: (ctx: Ctx) =>
    withTenant(ctx.companyId, async (tx) => {
      const companyId = ctx.companyId;
      const { timeZone } = await getSettings(tx, companyId);
      const open = await tx.hrAttendance.findMany({ where: { companyId, outAt: null }, include: { employee: person }, orderBy: { inAt: "asc" } });
      const waiting = await tx.employee.findMany({
        where: { companyId, status: "ACTIVE", hrAttendance: { none: { outAt: null } } }, select: { id: true, joiningDate: true, ...person.select }, orderBy: { code: "asc" },
      });
      return {
        today: today(timeZone),
        clockIn: waiting.map((e) => ({ id: e.id, ...who(e), ready: !!e.joiningDate })),
        clockOut: open.map((r) => ({ ...view(r, timeZone), ...who(r.employee) })),
      };
    }),

  timesheet: (ctx: Ctx, { from, to, employeeId }: z.output<typeof rangeQuery>) =>
    withTenant(ctx.companyId, async (tx) => {
      const companyId = ctx.companyId;
      const { timeZone } = await getSettings(tx, companyId);
      const end = to ?? today(timeZone);
      const start = from ?? `${end.slice(0, 7)}-01`;
      const rows = await tx.hrAttendance.findMany({
        where: { companyId, date: { gte: utcDate(start), lte: utcDate(end) }, ...(employeeId ? { employeeId } : {}) },
        include: { employee: person }, orderBy: [{ date: "desc" }, { inAt: "desc" }], take: 5000,
      });
      return rows.map((r) => ({ ...view(r, timeZone), ...who(r.employee) }));
    }),

  clockIn: (ctx: Ctx, input: z.output<typeof clockInSchema>) =>
    withTenant(ctx.companyId, async (tx) => {
      const settings = await getSettings(tx, ctx.companyId);
      const inAt = instant(input, settings.timeZone);
      const ids = [...new Set(input.employeeIds)].sort();
      for (const id of ids) {
        const employee = await lockEmployee(tx, ctx.companyId, id);
        if (employee.status !== "ACTIVE") throw AppError.conflict(`${fullName(employee)} is not an active employee.`);
        await addShift(tx, ctx, employee, settings, { inAt, outAt: null, source: "HR", note: input.note });
        await audit(tx, ctx, "Action", `attendance of ${employee.code}`, "Clocked in");
      }
      return { count: ids.length };
    }),

  clockOut: (ctx: Ctx, input: z.output<typeof clockOutSchema>) =>
    withTenant(ctx.companyId, async (tx) => {
      const companyId = ctx.companyId;
      const settings = await getSettings(tx, companyId);
      const outAt = instant(input, settings.timeZone);
      const rows = await tx.hrAttendance.findMany({ where: { companyId, id: { in: input.ids } }, orderBy: { employeeId: "asc" } });
      if (rows.length !== new Set(input.ids).size) throw AppError.notFound("Some records no longer exist.");
      for (const found of rows) {
        const employee = await lockEmployee(tx, companyId, found.employeeId);
        // Read again under the lock, so a shift is closed once.
        const row = await tx.hrAttendance.findFirstOrThrow({ where: { companyId, id: found.id } });
        if (row.outAt) throw AppError.conflict(`${fullName(employee)} is already clocked out.`);
        if (outAt.getTime() - row.inAt.getTime() > MAX_SHIFT_MS) {
          throw AppError.conflict(`${fullName(employee)} forgot to clock out. Enter the date and time the shift actually ended.`);
        }
        await check(tx, companyId, employee, row.inAt, outAt, settings, row.id);
        await tx.hrAttendance.update({ where: { id: row.id }, data: { outAt, outBy: ctx.user.name, outSource: "HR" } });
        await audit(tx, ctx, "Action", `attendance of ${employee.code}`, "Clocked out");
      }
      return { count: rows.length };
    }),

  add: (ctx: Ctx, input: z.output<typeof recordSchema>) =>
    withTenant(ctx.companyId, async (tx) => {
      const settings = await getSettings(tx, ctx.companyId);
      const employee = await lockEmployee(tx, ctx.companyId, input.employeeId);
      const row = await addShift(tx, ctx, employee, settings, {
        inAt: zonedToUtc(input.inDate, input.inTime, settings.timeZone), outAt: zonedToUtc(input.outDate, input.outTime, settings.timeZone),
        source: "Manual", note: input.note,
      });
      await audit(tx, ctx, "Created", `attendance of ${employee.code}`, `Added a record for ${input.inDate}`);
      return { id: row.id };
    }),

  update: (ctx: Ctx, id: string, input: z.output<typeof recordSchema>) =>
    withTenant(ctx.companyId, async (tx) => {
      const companyId = ctx.companyId;
      const settings = await getSettings(tx, companyId);
      const employee = await lockEmployee(tx, companyId, input.employeeId);
      const existing = await tx.hrAttendance.findFirst({ where: { companyId, id, employeeId: employee.id } });
      if (!existing) throw AppError.notFound();
      assertUnlocked(iso(existing.date), settings);
      const inAt = zonedToUtc(input.inDate, input.inTime, settings.timeZone);
      const outAt = zonedToUtc(input.outDate, input.outTime, settings.timeZone);
      const date = await check(tx, companyId, employee, inAt, outAt, settings, id);
      await tx.hrAttendance.update({
        where: { id }, data: { date: utcDate(date), inAt, outAt, note: input.note, inBy: ctx.user.name, inSource: "Manual", outBy: ctx.user.name, outSource: "Manual" },
      });
      await remark(tx, companyId, employee, date, settings.timeZone);
      if (date !== iso(existing.date)) await remark(tx, companyId, employee, iso(existing.date), settings.timeZone);
      await audit(tx, ctx, "Updated", `attendance of ${employee.code}`, `Edited the record of ${date}`);
    }),

  remove: (ctx: Ctx, id: string) =>
    withTenant(ctx.companyId, async (tx) => {
      const companyId = ctx.companyId;
      const settings = await getSettings(tx, companyId);
      const found = await tx.hrAttendance.findFirst({ where: { companyId, id } });
      if (!found) throw AppError.notFound();
      const employee = await lockEmployee(tx, companyId, found.employeeId);
      assertUnlocked(iso(found.date), settings);
      await tx.hrAttendance.delete({ where: { id } });
      await remark(tx, companyId, employee, iso(found.date), settings.timeZone);
      await audit(tx, ctx, "Deleted", `attendance of ${employee.code}`, `Deleted the record of ${iso(found.date)}`);
    }),

  template: () => workbook("Attendance", ["Employee Code", "Clock-in Date", "Clock-in Time", "Clock-out Date", "Clock-out Time", "Note"], []),

  /** Every row is checked; rows are written only if all of them pass. */
  async import(ctx: Ctx, upload: z.output<typeof attendanceImportSchema>) {
    const rows = await readSheet(upload, 1000);
    const errors: { row: number; message: string }[] = [];
    // Thrown to roll the whole import back once every row has been tried.
    const rollback = new Error("rollback");
    let valid = 0;
    try {
      await withTenant(ctx.companyId, async (tx) => {
        const companyId = ctx.companyId;
        const settings = await getSettings(tx, companyId);
        const byCode = new Map((await tx.employee.findMany({ where: { companyId }, select: { id: true, code: true } })).map((e) => [e.code.toUpperCase(), e.id]));
        const locked = new Map<string, Employee>();
        for (const id of [...new Set(rows.map((r) => byCode.get(r.values["Employee Code"]?.toUpperCase() ?? "")).filter((v): v is string => !!v))].sort()) {
          locked.set(id, await lockEmployee(tx, companyId, id));
        }
        for (const { row, values } of rows) {
          const employee = locked.get(byCode.get(values["Employee Code"]?.toUpperCase() ?? "") ?? "");
          const parsed = recordSchema.safeParse({
            employeeId: employee?.id, inDate: isoDate(values["Clock-in Date"] ?? ""), inTime: values["Clock-in Time"]?.padStart(5, "0"),
            outDate: isoDate(values["Clock-out Date"] ?? ""), outTime: values["Clock-out Time"]?.padStart(5, "0"), note: values.Note,
          });
          if (!employee) errors.push({ row, message: "Unknown employee code." });
          else if (!parsed.success) errors.push({ row, message: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join(" ") });
          else {
            try {
              // Refusals are decided before anything is written, so the transaction stays usable.
              await addShift(tx, ctx, employee, settings, {
                inAt: zonedToUtc(parsed.data.inDate, parsed.data.inTime, settings.timeZone),
                outAt: zonedToUtc(parsed.data.outDate, parsed.data.outTime, settings.timeZone), source: "Import", note: parsed.data.note,
              });
              valid++;
            } catch (err) {
              if (!(err instanceof AppError)) throw err;
              errors.push({ row, message: err.message });
            }
          }
        }
        if (upload.validateOnly || errors.length) throw rollback;
        await audit(tx, ctx, "Created", "attendance", `Imported ${valid} record(s)`);
      });
    } catch (err) {
      if (err !== rollback) throw err;
    }
    const imported = upload.validateOnly || errors.length ? 0 : valid;
    return { total: rows.length, valid, invalid: errors.length, errors: errors.slice(0, 100), imported };
  },
};
