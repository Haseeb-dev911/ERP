import { z } from "zod";
import { withTenant } from "../../../../src/database/prisma";
import { AppError } from "../../../../src/shared/errors";
import type { Ctx } from "../../../../src/shared/http";
import { required } from "../../../../src/shared/validation";
import { fullName } from "../../shared/employee";
import { getSettings } from "../../shared/settings";
import { addDays, iso, localParts, today, utcDate, weekStart } from "../../shared/time";
import { attendanceService } from "../attendance/attendance.service";

export const WIDGETS = ["quickActions", "employeeOverview", "pendingApprovals", "attendance", "leaveStatus"] as const;

export const layoutSchema = z.strictObject({
  name: required(60),
  widgets: z.array(z.enum(WIDGETS)).min(1, "Choose at least one widget.").max(WIDGETS.length),
  isDefault: z.boolean().default(false),
});

export const dashboardService = {
  /**
   * Every figure is counted from this company's records on each load. A user only gets the
   * sections their permissions cover.
   */
  data: (ctx: Ctx, permissions: ReadonlySet<string>) =>
    withTenant(ctx.companyId, async (tx) => {
      const companyId = ctx.companyId;
      const { timeZone } = await getSettings(tx, companyId);
      const now = today(timeZone);
      const day = utcDate(now);
      const can = (p: string) => permissions.has(p);

      const overview = can("employees.view")
        ? {
            total: await tx.employee.count({ where: { companyId, status: "ACTIVE" } }),
            online: await tx.hrEmployee.count({ where: { companyId, userId: { not: null }, employee: { status: "ACTIVE" } } }),
            onLeave: (await tx.hrLeave.findMany({ where: { companyId, status: "APPROVED", fromDate: { lte: day }, toDate: { gte: day } }, distinct: ["employeeId"], select: { employeeId: true } })).length,
            late: (await tx.hrAttendance.findMany({ where: { companyId, date: day, lateMinutes: { gt: 0 } }, distinct: ["employeeId"], select: { employeeId: true } })).length,
          }
        : null;

      const pending = {
        leaves: can("leaves.view") ? await tx.hrLeave.count({ where: { companyId, status: "PENDING" } }) : null,
        toil: can("time.view") ? await tx.hrToil.count({ where: { companyId, status: "PENDING" } }) : null,
        overtime: can("time.view") ? await tx.hrOvertime.count({ where: { companyId, status: "PENDING" } }) : null,
        expenses: can("expenses.view") ? await tx.hrExpenseClaim.count({ where: { companyId, status: "SUBMITTED" } }) : null,
      };

      let attendance = null;
      if (can("attendance.view")) {
        const rows = await tx.hrAttendance.findMany({
          where: { companyId, OR: [{ date: day }, { outAt: null }] }, include: { employee: attendanceService.person }, orderBy: { inAt: "desc" }, take: 200,
        });
        const at = (instant: Date) => { const p = localParts(instant, timeZone); return p.date === now ? p.time : `${p.date} ${p.time}`; };
        const base = (r: (typeof rows)[number]) => ({ id: r.id, employee: attendanceService.who(r.employee).employee, department: r.employee.department?.name ?? "" });
        attendance = {
          clockIn: rows.map((r) => ({ ...base(r), time: at(r.inAt), open: !r.outAt, late: r.lateMinutes > 0 })),
          clockOut: rows.filter((r) => r.outAt).map((r) => ({ ...base(r), time: at(r.outAt!) })),
        };
      }

      let leave = null;
      if (can("leaves.view")) {
        const monday = weekStart(now);
        const sunday = addDays(monday, 6);
        const tomorrow = addDays(now, 1);
        const rows = await tx.hrLeave.findMany({
          where: { companyId, status: "APPROVED", fromDate: { lte: utcDate(tomorrow > sunday ? tomorrow : sunday) }, toDate: { gte: utcDate(monday) } },
          include: { employee: { select: { firstName: true, lastName: true } } }, orderBy: { fromDate: "asc" },
        });
        const within = (from: string, to: string) =>
          rows.filter((l) => iso(l.fromDate) <= to && iso(l.toDate) >= from)
            .map((l) => ({ id: l.id, employee: fullName(l.employee), category: l.category, from: iso(l.fromDate), to: iso(l.toDate) }));
        leave = { today: within(now, now), tomorrow: within(tomorrow, tomorrow), week: within(monday, sunday) };
      }

      return { date: now, overview, pending, attendance, leave };
    }),

  layouts: (ctx: Ctx) =>
    withTenant(ctx.companyId, (tx) => tx.hrDashboardLayout.findMany({ where: { companyId: ctx.companyId, userId: ctx.user.id }, orderBy: { name: "asc" } })),

  /** A user's own layouts; one of them may be the default. */
  saveLayout: (ctx: Ctx, input: z.output<typeof layoutSchema>, id?: string) =>
    withTenant(ctx.companyId, async (tx) => {
      const mine = { companyId: ctx.companyId, userId: ctx.user.id };
      if (id && !(await tx.hrDashboardLayout.count({ where: { ...mine, id } }))) throw AppError.notFound("Dashboard not found.");
      if (input.isDefault) await tx.hrDashboardLayout.updateMany({ where: mine, data: { isDefault: false } });
      const data = { ...input, widgets: [...new Set(input.widgets)] };
      if (id) await tx.hrDashboardLayout.update({ where: { id }, data });
      else await tx.hrDashboardLayout.create({ data: { ...data, ...mine } });
    }),

  removeLayout: (ctx: Ctx, id: string) =>
    withTenant(ctx.companyId, async (tx) => {
      const deleted = await tx.hrDashboardLayout.deleteMany({ where: { companyId: ctx.companyId, userId: ctx.user.id, id } });
      if (!deleted.count) throw AppError.notFound("Dashboard not found.");
    }),
};
