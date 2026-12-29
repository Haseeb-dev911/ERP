import Decimal from "decimal.js";
import { withTenant } from "../../../../src/database/prisma";
import type { Ctx } from "../../../../src/shared/http";
import { outstanding } from "../loans/loans.balance";
import type { LogQuery } from "./overview.controller";
import { overviewRepository as repo } from "./overview.repository";

export const overviewService = {
  dashboard(ctx: Ctx) {
    return withTenant(ctx.companyId, async (tx) => {
      const now = new Date();
      const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
      const to = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
      const counts = Object.fromEntries((await repo.employeeCounts(tx, ctx.companyId)).map((c) => [c.status, c._count]));
      const loans = await repo.loans(tx, ctx.companyId);
      const active = loans.filter((l) => l.status === "ACTIVE");
      return {
        employees: { active: counts.ACTIVE ?? 0, inactive: counts.INACTIVE ?? 0, terminated: counts.TERMINATED ?? 0 },
        loans: { active: active.length, outstanding: active.reduce((s, l) => s.plus(outstanding(l)), new Decimal(0)).toFixed(2) },
        advancesThisMonth: (await repo.advancesBetween(tx, ctx.companyId, from, to))._sum.amount?.toFixed(2) ?? "0.00",
        recentEmployees: (await repo.recentEmployees(tx, ctx.companyId)).map((e) => ({
          id: e.id, code: e.code, name: [e.firstName, e.lastName].filter(Boolean).join(" "), department: e.department?.name ?? "—",
        })),
        recentLoans: loans.slice(0, 5).map((l) => ({
          id: l.id, reference: l.reference, employee: [l.employee.firstName, l.employee.lastName].filter(Boolean).join(" "),
          amount: l.amount.toFixed(2), outstanding: outstanding(l).toFixed(2), status: l.status,
        })),
      };
    });
  },
  logs: (ctx: Ctx, q: LogQuery) =>
    withTenant(ctx.companyId, async (tx) => {
      const where = {
        companyId: ctx.companyId,
        event: q.event,
        userName: q.user ? { contains: q.user, mode: "insensitive" as const } : undefined,
        record: q.record ? { contains: q.record, mode: "insensitive" as const } : undefined,
        createdAt: q.from || q.to ? {
          gte: q.from ? new Date(`${q.from}T00:00:00+05:00`) : undefined,
          lte: q.to ? new Date(`${q.to}T23:59:59.999+05:00`) : undefined,
        } : undefined,
      };
      return {
        items: await tx.auditLog.findMany({ where, orderBy: { createdAt: "desc" }, skip: (q.page - 1) * 20, take: 20 }),
        total: await tx.auditLog.count({ where }),
      };
    }),
};
