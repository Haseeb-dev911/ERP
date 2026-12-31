import { z } from "zod";
import { prisma, withTenant } from "../../../../src/database/prisma";
import { audit } from "../../../../src/shared/audit";
import { AppError } from "../../../../src/shared/errors";
import type { Ctx } from "../../../../src/shared/http";
import { required, text } from "../../../../src/shared/validation";
import { fullName } from "../../shared/employee";
import { PERMISSIONS_OF } from "../../shared/permissions";
import { ATTENDANCE_MODES, getSettings, LEAVE_CATEGORIES, saveSettings, type Settings } from "../../shared/settings";
import { addDays, TIME_ZONES, zonedToUtc } from "../../shared/time";

const categories = z.array(z.enum(LEAVE_CATEGORIES)).max(LEAVE_CATEGORIES.length);
const names = z.array(z.string().max(60)).max(60);
const note = z.strictObject({ enabled: z.boolean(), subject: required(150), text: required(2000) });
const mode = z.enum(ATTENDANCE_MODES, "Select a mode.");

/** Each settings screen saves its own part. */
export const settingsSchema = z.strictObject({
  timeZone: z.enum(TIME_ZONES, "Select a time zone.").optional(),
  leaveTypes: z.strictObject({ hr: categories, manager: categories, employee: categories }).optional(),
  toilExpiryMonths: z.coerce.number().int().min(0).max(12).optional(),
  attendance: z.strictObject({
    scope: z.enum(["GLOBAL", "EMPLOYEE"]), mode,
    lockDate: z.union([z.iso.date("Use a valid date."), z.literal("")]).nullish().transform((v) => v || null),
  }).optional(),
  notifications: z.strictObject({ leaveRequest: note, leaveDecision: note, claimRequest: note, claimDecision: note, timeRequest: note, timeDecision: note, documentReminder: note }).partial().optional(),
  content: z.strictObject({
    employees: names, leaves: names, expenses: names, tabs: names,
    labels: z.record(z.string().max(80), required(40)).refine((all) => Object.keys(all).length <= 100, "Too many names.").default({}),
    order: z.strictObject({ employees: names, leaves: names, expenses: names, tabs: names }).partial().default({}),
  }).optional(),
});
export const modesSchema = z.strictObject({ modes: z.array(z.strictObject({ employeeId: z.uuid(), mode })).max(2000) });
/** Which names are valid depends on the role's dashboard, so that is checked when saving. */
export const roleSchema = z.strictObject({
  name: required(60),
  permissions: z.array(z.string().max(60)).min(1, "Choose at least one permission.").max(200),
});
export const logsQuery = z.object({
  event: text(20).optional(), user: text(120).optional(), search: text(120).optional(),
  from: z.iso.date().optional(), to: z.iso.date().optional(), page: z.coerce.number().int().min(1).default(1),
});

const PAGE = 50;

/** Managing roles must not be a way to get more than one already has. */
function assertWithin(held: ReadonlySet<string>, permissions: readonly string[]) {
  if (permissions.some((p) => !held.has(p))) throw AppError.forbidden();
}

export const adminService = {
  settings: (ctx: Ctx) => withTenant(ctx.companyId, (tx) => getSettings(tx, ctx.companyId)),

  save: (ctx: Ctx, input: z.output<typeof settingsSchema>) =>
    withTenant(ctx.companyId, async (tx) => {
      const change = Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined)) as Partial<Settings>;
      await saveSettings(tx, ctx.companyId, change);
      await audit(tx, ctx, "Updated", "settings", `Changed ${Object.keys(change).join(", ")}`);
    }),

  modes: (ctx: Ctx) =>
    withTenant(ctx.companyId, async (tx) => {
      const { attendance } = await getSettings(tx, ctx.companyId);
      return (await tx.employee.findMany({
        where: { companyId: ctx.companyId, status: "ACTIVE" }, orderBy: { code: "asc" },
        select: { id: true, code: true, firstName: true, lastName: true, department: { select: { name: true } }, hr: { select: { attendanceMode: true } } },
      })).map((e) => ({
        id: e.id, code: e.code, employee: fullName(e), department: e.department?.name ?? "",
        mode: (attendance.scope === "EMPLOYEE" && e.hr?.attendanceMode) || attendance.mode,
      }));
    }),

  saveModes: (ctx: Ctx, { modes }: z.output<typeof modesSchema>) =>
    withTenant(ctx.companyId, async (tx) => {
      const companyId = ctx.companyId;
      const ids = new Set((await tx.employee.findMany({ where: { companyId }, select: { id: true } })).map((e) => e.id));
      for (const { employeeId, mode: attendanceMode } of modes) {
        if (!ids.has(employeeId)) throw AppError.notFound("Employee not found.");
        await tx.hrEmployee.upsert({
          where: { companyId_employeeId: { companyId, employeeId } }, create: { companyId, employeeId, attendanceMode }, update: { attendanceMode },
        });
      }
      await audit(tx, ctx, "Updated", "attendance settings", `Set the attendance mode of ${modes.length} employee(s)`);
    }),

  roles: (ctx: Ctx) =>
    withTenant(ctx.companyId, async (tx) =>
      (await tx.hrRole.findMany({ where: { companyId: ctx.companyId }, include: { _count: { select: { members: true } } }, orderBy: [{ dashboard: "asc" }, { name: "asc" }] }))
        .map(({ _count, ...r }) => ({ id: r.id, name: r.name, dashboard: r.dashboard, permissions: r.permissions, users: _count.members }))),

  saveRole: (ctx: Ctx, held: ReadonlySet<string>, input: z.output<typeof roleSchema>, id?: string) =>
    withTenant(ctx.companyId, async (tx) => {
      const role = id ? await tx.hrRole.findFirst({ where: { companyId: ctx.companyId, id } }) : null;
      if (id && !role) throw AppError.notFound("Role not found.");
      const dashboard = role?.dashboard ?? "HR";
      const permissions = [...new Set(input.permissions)];
      const known = PERMISSIONS_OF[dashboard] as readonly string[];
      if (permissions.some((p) => !known.includes(p))) {
        throw AppError.badRequest("Choose permissions from this role's list.", [{ field: "permissions", message: "Unknown permission." }]);
      }
      if (dashboard === "HR") {
        assertWithin(held, permissions);
        if (role) assertWithin(held, role.permissions);
        // Changing a role changes what its holders may do, which for HR staff is the owner's decision.
        if (role && (await tx.hrMember.count({ where: { companyId: ctx.companyId, roleId: role.id, userId: { not: ctx.user.id } } }))) {
          const { ownerId } = await prisma.company.findUniqueOrThrow({ where: { id: ctx.companyId }, select: { ownerId: true } });
          if (ownerId !== ctx.user.id) throw AppError.forbidden("Other HR users have this role, so only the owner can change it.");
        }
      }
      // The built-in Manager and Employee roles keep their names.
      const name = dashboard === "HR" ? input.name : role!.name;
      const data = { name, nameKey: name.toLowerCase(), permissions };
      if (role) await tx.hrRole.update({ where: { id: role.id }, data });
      else await tx.hrRole.create({ data: { ...data, companyId: ctx.companyId } });
      await audit(tx, ctx, id ? "Updated" : "Created", `role ${name}`, `${permissions.length} permission(s)`);
    }),

  removeRole: (ctx: Ctx, held: ReadonlySet<string>, id: string) =>
    withTenant(ctx.companyId, async (tx) => {
      const companyId = ctx.companyId;
      const role = await tx.hrRole.findFirst({ where: { companyId, id } });
      if (!role) throw AppError.notFound("Role not found.");
      if (role.dashboard !== "HR") throw AppError.conflict("The built-in Manager and Employee roles cannot be deleted.");
      assertWithin(held, role.permissions);
      if (await tx.hrMember.count({ where: { companyId, roleId: id } })) throw AppError.conflict("Users still have this role.");
      const waiting = await tx.hrInvitation.findMany({ where: { companyId, acceptedAt: null, revokedAt: null }, select: { access: true } });
      if (waiting.some((i) => (i.access as { roleId: string }[]).some((g) => g.roleId === id))) {
        throw AppError.conflict("An invitation that has not been accepted uses this role. Revoke it first.");
      }
      await tx.hrRole.delete({ where: { id } });
      await audit(tx, ctx, "Deleted", `role ${role.name}`, "Deleted a role");
    }),

  logs: (ctx: Ctx, q: z.output<typeof logsQuery>) =>
    withTenant(ctx.companyId, async (tx) => {
      // The dates are the company's days, so they start and end at its midnight.
      const { timeZone } = await getSettings(tx, ctx.companyId);
      const midnight = (day: string) => zonedToUtc(day, "00:00", timeZone);
      const where = {
        companyId: ctx.companyId,
        ...(q.event ? { event: q.event } : {}),
        ...(q.user ? { userName: { contains: q.user, mode: "insensitive" as const } } : {}),
        ...(q.search ? { OR: [{ record: { contains: q.search, mode: "insensitive" as const } }, { summary: { contains: q.search, mode: "insensitive" as const } }] } : {}),
        ...(q.from || q.to
          ? { createdAt: { ...(q.from ? { gte: midnight(q.from) } : {}), ...(q.to ? { lt: midnight(addDays(q.to, 1)) } : {}) } }
          : {}),
      };
      const rows = await tx.auditLog.findMany({ where, orderBy: { createdAt: "desc" }, skip: (q.page - 1) * PAGE, take: PAGE });
      return { rows, pages: Math.max(1, Math.ceil((await tx.auditLog.count({ where })) / PAGE)) };
    }),
};
