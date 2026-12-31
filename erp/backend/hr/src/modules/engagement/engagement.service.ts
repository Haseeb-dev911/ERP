import { z } from "zod";
import { withTenant, type Tx } from "../../../../src/database/prisma";
import { audit } from "../../../../src/shared/audit";
import { AppError } from "../../../../src/shared/errors";
import type { Ctx } from "../../../../src/shared/http";
import { optional, optionalDate, required } from "../../../../src/shared/validation";
import { fullName, requireEmployee } from "../../shared/employee";
import { removeFiles } from "../../shared/files";
import { getSettings } from "../../shared/settings";
import { addDays, iso, today, utcDate, weekStart } from "../../shared/time";
import { valuesIn } from "../lists/lists.service";

export const BADGES = ["Bronze Star", "Silver Shield", "Gold Medal", "Platinum Trophy"] as const;

export const kudosSchema = z.strictObject({
  employeeId: z.uuid("Select an employee."),
  type: required(80),
  badge: z.union([z.enum(BADGES), z.literal("")]).optional().transform((v) => v || null),
  detail: optional(500),
});
export const periodQuery = z.object({ period: z.enum(["week", "month", "year"]).default("month") });

export const documentSchema = z.strictObject({
  title: required(150),
  type: required(80),
  issuer: optional(100),
  issuedOn: optionalDate,
  expiresOn: optionalDate,
  description: optional(500),
  mandatory: z.boolean().default(false),
  reminderDate: optionalDate,
  reminderMessage: optional(200),
});

async function assertKudos(tx: Tx, companyId: string, input: z.output<typeof kudosSchema>) {
  await requireEmployee(tx, companyId, input.employeeId);
  if (!(await valuesIn(tx, companyId, "kudos_type")).some((v) => v.name === input.type)) {
    throw AppError.badRequest("Select a kudos type.", [{ field: "type", message: "Select a type from the list." }]);
  }
}

export const kudosService = {
  list: (ctx: Ctx) =>
    withTenant(ctx.companyId, async (tx) =>
      (await tx.hrKudos.findMany({ where: { companyId: ctx.companyId }, include: { employee: { select: { firstName: true, lastName: true } } }, orderBy: { createdAt: "desc" }, take: 500 }))
        .map(({ employee, ...k }) => ({ ...k, employee: fullName(employee) }))),

  create: (ctx: Ctx, input: z.output<typeof kudosSchema>) =>
    withTenant(ctx.companyId, async (tx) => {
      await assertKudos(tx, ctx.companyId, input);
      await tx.hrKudos.create({ data: { ...input, companyId: ctx.companyId, givenByName: ctx.user.name } });
      await audit(tx, ctx, "Created", "kudos", `Gave ${input.type} kudos`);
    }),

  update: (ctx: Ctx, id: string, input: z.output<typeof kudosSchema>) =>
    withTenant(ctx.companyId, async (tx) => {
      await assertKudos(tx, ctx.companyId, input);
      const changed = await tx.hrKudos.updateMany({ where: { companyId: ctx.companyId, id }, data: input });
      if (!changed.count) throw AppError.notFound();
      await audit(tx, ctx, "Updated", "kudos", "Edited kudos");
    }),

  remove: (ctx: Ctx, id: string) =>
    withTenant(ctx.companyId, async (tx) => {
      const deleted = await tx.hrKudos.deleteMany({ where: { companyId: ctx.companyId, id } });
      if (!deleted.count) throw AppError.notFound();
      await audit(tx, ctx, "Deleted", "kudos", "Deleted kudos");
    }),

  /** Kudos received per employee. FastHR's points per badge were not observed, so these are counts. */
  leaderboard: (ctx: Ctx, period: "week" | "month" | "year") =>
    withTenant(ctx.companyId, async (tx) => {
      const now = today((await getSettings(tx, ctx.companyId)).timeZone);
      const from = period === "week" ? weekStart(now) : period === "month" ? `${now.slice(0, 7)}-01` : `${now.slice(0, 4)}-01-01`;
      const rows = await tx.hrKudos.findMany({
        where: { companyId: ctx.companyId, createdAt: { gte: utcDate(from) } }, include: { employee: { select: { firstName: true, lastName: true } } },
      });
      const board = new Map<string, { id: string; employee: string; total: number; badges: Record<string, number> }>();
      for (const k of rows) {
        const entry = board.get(k.employeeId) ?? { id: k.employeeId, employee: fullName(k.employee), total: 0, badges: {} };
        entry.total++;
        if (k.badge) entry.badges[k.badge] = (entry.badges[k.badge] ?? 0) + 1;
        board.set(k.employeeId, entry);
      }
      return [...board.values()].sort((a, b) => b.total - a.total || a.employee.localeCompare(b.employee));
    }),
};

export const documentsService = {
  list: (ctx: Ctx) =>
    withTenant(ctx.companyId, async (tx) => {
      const now = today((await getSettings(tx, ctx.companyId)).timeZone);
      const files = await tx.hrFile.findMany({ where: { companyId: ctx.companyId, ownerType: "document" }, select: { id: true, ownerId: true, name: true } });
      return (await tx.hrDocument.findMany({ where: { companyId: ctx.companyId }, include: { reads: true }, orderBy: { createdAt: "desc" } }))
        .map(({ reads, ...d }) => ({
          ...d, issuedOn: d.issuedOn ? iso(d.issuedOn) : "", expiresOn: d.expiresOn ? iso(d.expiresOn) : "", reminderDate: d.reminderDate ? iso(d.reminderDate) : "",
          expired: !!d.expiresOn && iso(d.expiresOn) < now, reminderDue: !!d.reminderDate && iso(d.reminderDate) <= now,
          read: reads.some((r) => r.userId === ctx.user.id), readers: reads.map((r) => ({ name: r.userName, readAt: r.readAt })),
          files: files.filter((f) => f.ownerId === d.id),
        }));
    }),

  save: (ctx: Ctx, input: z.output<typeof documentSchema>, id?: string) =>
    withTenant(ctx.companyId, async (tx) => {
      if (input.issuedOn && input.expiresOn && input.expiresOn < input.issuedOn) {
        throw AppError.badRequest("The expiry date is before the issue date.", [{ field: "expiresOn", message: "Cannot be before Issued On." }]);
      }
      let saved = id;
      if (id) {
        const changed = await tx.hrDocument.updateMany({ where: { companyId: ctx.companyId, id }, data: input });
        if (!changed.count) throw AppError.notFound("Document not found.");
      } else saved = (await tx.hrDocument.create({ data: { ...input, companyId: ctx.companyId } })).id;
      await audit(tx, ctx, id ? "Updated" : "Created", `document ${input.title}`, `${id ? "Updated" : "Added"} a company document`);
      return { id: saved };
    }),

  markRead: (ctx: Ctx, id: string) =>
    withTenant(ctx.companyId, async (tx) => {
      if (!(await tx.hrDocument.count({ where: { companyId: ctx.companyId, id } }))) throw AppError.notFound("Document not found.");
      await tx.hrDocumentRead.upsert({
        where: { companyId_documentId_userId: { companyId: ctx.companyId, documentId: id, userId: ctx.user.id } },
        create: { companyId: ctx.companyId, documentId: id, userId: ctx.user.id, userName: ctx.user.name }, update: {},
      });
    }),

  remove: (ctx: Ctx, id: string) => documentsService.removeMany(ctx, [id]),

  /** All of them or none: an id that is not this company's stops the whole delete. */
  removeMany: (ctx: Ctx, ids: string[]) =>
    withTenant(ctx.companyId, async (tx) => {
      const where = { companyId: ctx.companyId, id: { in: ids } };
      const documents = await tx.hrDocument.findMany({ where, select: { id: true, title: true } });
      if (documents.length !== new Set(ids).size) throw AppError.notFound("Document not found.");
      await removeFiles(tx, ctx.companyId, "document", { in: ids });
      await tx.hrDocument.deleteMany({ where });
      for (const document of documents) await audit(tx, ctx, "Deleted", `document ${document.title}`, "Deleted a company document");
      return { deleted: documents.length };
    }),
};

export const deleteDocumentsSchema = z.strictObject({ ids: z.array(z.uuid()).min(1, "Select at least one document.").max(100) });

export const calendarQuery = z.object({ year: z.coerce.number().int().min(2000).max(2100), employeeId: z.uuid() });
export const teamQuery = z.object({ start: z.iso.date().optional() });

/**
 * A leave as the calendar shows it. Without leaves.view only the days are given: not the type
 * (sickness is private) and not the reason.
 */
const onCalendar = (
  l: { id: string; employeeId: string; category: string; status: string; fromDate: Date; toDate: Date; units: { toString(): string }; notes: string | null },
  details: boolean,
) => ({
  id: l.id, employeeId: l.employeeId, category: details ? l.category : "LEAVE", status: l.status,
  fromDate: iso(l.fromDate), toDate: iso(l.toDate), units: l.units.toString(), notes: details ? l.notes : null,
});

export const calendarService = {
  /** One employee's leave and holidays in a calendar year. */
  year: (ctx: Ctx, { year, employeeId }: z.output<typeof calendarQuery>, details: boolean) =>
    withTenant(ctx.companyId, async (tx) => {
      const companyId = ctx.companyId;
      const employee = await requireEmployee(tx, companyId, employeeId);
      const range = { gte: utcDate(`${year}-01-01`), lte: utcDate(`${year}-12-31`) };
      const leaves = await tx.hrLeave.findMany({
        where: { companyId, employeeId, status: { in: ["PENDING", "APPROVED"] }, fromDate: { lte: range.lte }, toDate: { gte: range.gte } }, orderBy: { fromDate: "asc" },
      });
      const holidays = employee.hr?.calendarId
        ? await tx.hrHoliday.findMany({ where: { companyId, calendarId: employee.hr.calendarId, fromDate: { lte: range.lte }, toDate: { gte: range.gte } } })
        : [];
      return {
        employee: fullName(employee),
        leaves: leaves.map((l) => onCalendar(l, details)),
        holidays: holidays.map((h) => ({ id: h.id, name: h.name, fromDate: iso(h.fromDate), toDate: iso(h.toDate) })),
      };
    }),

  /** Every employee's leave in one week, Monday first. */
  team: (ctx: Ctx, details: boolean, start?: string, employeeIds?: string[]) =>
    withTenant(ctx.companyId, async (tx) => {
      const companyId = ctx.companyId;
      const monday = weekStart(start ?? today((await getSettings(tx, companyId)).timeZone));
      const sunday = utcDate(addDays(monday, 6));
      const employees = await tx.employee.findMany({
        where: { companyId, status: "ACTIVE", ...(employeeIds ? { id: { in: employeeIds } } : {}) }, orderBy: { code: "asc" },
        select: { id: true, firstName: true, lastName: true, departmentId: true, hr: { select: { teamId: true } } },
      });
      const leaves = await tx.hrLeave.findMany({
        where: { companyId, status: { in: ["PENDING", "APPROVED"] }, fromDate: { lte: sunday }, toDate: { gte: utcDate(monday) }, employeeId: { in: employees.map((e) => e.id) } },
      });
      return {
        start: monday,
        previous: addDays(monday, -7),
        next: addDays(monday, 7),
        employees: employees.map((e) => ({ id: e.id, name: fullName(e), departmentId: e.departmentId, teamId: e.hr?.teamId ?? null })),
        leaves: leaves.map((l) => onCalendar(l, details)),
      };
    }),
};
