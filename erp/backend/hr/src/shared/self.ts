import type { NextFunction, Request, RequestHandler, Response } from "express";
import { prisma, withTenant, type Tx } from "../../../src/database/prisma";
import { AppError } from "../../../src/shared/errors";
import { idParam, type Ctx } from "../../../src/shared/http";
import { EMPLOYEE_PERMISSIONS, MANAGER_PERMISSIONS, type EmployeePermission, type ManagerPermission } from "./permissions";

export const DASHBOARDS = ["HR", "MANAGER", "EMPLOYEE"] as const;
export type Dashboard = (typeof DASHBOARDS)[number];
export const DASHBOARD_NAMES: Record<Dashboard, string> = { HR: "HR", MANAGER: "Manager", EMPLOYEE: "Employee" };

declare module "express-serve-static-core" {
  interface Request {
    /** Who is asking on the Employee or Manager side; `employeeId` is null only for an owner with no employee record. */
    member?: { employeeId: string | null; permissions: ReadonlySet<string> };
  }
}

/** The employee record a login belongs to in this company, if any. */
export async function linkedEmployeeId(tx: Tx, companyId: string, userId: string) {
  return (await tx.hrEmployee.findFirst({ where: { companyId, userId }, select: { employeeId: true } }))?.employeeId ?? null;
}

/** Nobody decides their own request, whatever their permissions. */
export async function assertNotSelf(tx: Tx, ctx: Ctx, employeeId: string) {
  if ((await linkedEmployeeId(tx, ctx.companyId, ctx.user.id)) === employeeId) {
    throw AppError.forbidden("You cannot decide your own request. Another approver has to do it.", "SELF_APPROVAL");
  }
}

/**
 * HR staff do not change what they themselves are entitled to. The owner may: they set the rules
 * those entitlements come from.
 */
export async function assertNotOwnRecord(tx: Tx, ctx: Ctx, employeeId: string) {
  if ((await linkedEmployeeId(tx, ctx.companyId, ctx.user.id)) !== employeeId) return;
  const company = await prisma.company.findUniqueOrThrow({ where: { id: ctx.companyId }, select: { ownerId: true } });
  if (company.ownerId !== ctx.user.id) {
    throw AppError.forbidden("You cannot do this on your own record. Ask the owner or another HR user.", "SELF_APPROVAL");
  }
}

/**
 * The employees a manager looks after: those who name them as an approver, plus the employees,
 * teams and groups given to them. Never themselves. `null` (an owner with no record) means everyone.
 */
export async function teamOf(tx: Tx, companyId: string, managerId: string | null, approver?: "LEAVE" | "EXPENSE") {
  if (!managerId) return (await tx.employee.findMany({ where: { companyId }, select: { id: true } })).map((e) => e.id);
  const scopes = await tx.hrManagerScope.findMany({ where: { companyId, managerId } });
  const rows = await tx.employee.findMany({
    where: {
      companyId, id: { not: managerId },
      OR: [
        { id: { in: scopes.flatMap((s) => s.employeeId ?? []) } },
        { hr: { teamId: { in: scopes.flatMap((s) => s.teamId ?? []) } } },
        { hr: { groupId: { in: scopes.flatMap((s) => s.groupId ?? []) } } },
        // Being someone's expense approver does not put their leave or attendance in your hands.
        { hrApprovers: { some: { approverId: managerId, ...(approver ? { kind: approver } : {}) } } },
      ],
    },
    select: { id: true },
  });
  return rows.map((e) => e.id);
}

/**
 * Resolves a request on the Employee or Manager side. The user needs that dashboard in this company
 * (the owner has both) and, except for the owner as manager, an active employee record.
 */
export function memberContext(dashboard: "EMPLOYEE" | "MANAGER") {
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      const companyId = idParam(req, "companyId");
      const userId = req.user!.id;
      const company = await prisma.company.findFirst({ where: { id: companyId, module: "HR" }, select: { ownerId: true } });
      if (!company) throw AppError.notFound("Company not found.");
      const isOwner = company.ownerId === userId;
      const { members, link } = await withTenant(companyId, async (tx) => ({
        members: await tx.hrMember.findMany({ where: { companyId, userId }, include: { role: true } }),
        link: await tx.hrEmployee.findFirst({ where: { companyId, userId }, select: { employeeId: true, employee: { select: { status: true } } } }),
      }));
      const own = members.find((m) => m.dashboard === dashboard);
      if (!isOwner && !own) {
        // Someone with another dashboard knows the company exists; anyone else is told nothing.
        throw members.length ? AppError.forbidden() : AppError.notFound("Company not found.");
      }
      if (!link && !(isOwner && dashboard === "MANAGER")) {
        throw AppError.conflict("Your login is not linked to an employee record. Ask HR to link it.");
      }
      if (link && link.employee.status !== "ACTIVE" && !isOwner) throw AppError.forbidden("Your employee record is not active.");
      const all: readonly string[] = dashboard === "MANAGER" ? MANAGER_PERMISSIONS : EMPLOYEE_PERMISSIONS;
      req.member = { employeeId: link?.employeeId ?? null, permissions: new Set(isOwner ? all : own!.role.permissions) };
      req.isOwner = isOwner;
      req.ctx = { user: req.user!, companyId, ip: req.ip };
      next();
    } catch (err) {
      next(err);
    }
  };
}

/** Route guard for the Employee and Manager sides. */
export const allow = (permission: EmployeePermission | ManagerPermission): RequestHandler => (req, _res, next) =>
  next(req.member?.permissions.has(permission) ? undefined : AppError.forbidden());
