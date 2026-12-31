import type { NextFunction, Request, RequestHandler, Response } from "express";
import { prisma, withTenant } from "../../../src/database/prisma";
import { AppError } from "../../../src/shared/errors";
import { idParam } from "../../../src/shared/http";
import { ALL_PERMISSIONS, type Permission } from "./permissions";

declare module "express-serve-static-core" {
  interface Request {
    permissions?: ReadonlySet<string>;
    /** The company's owner, who alone can use payroll and give HR access. */
    isOwner?: boolean;
  }
}

/**
 * Resolves a request on the HR side. The company's owner holds every HR permission; a member with
 * the HR dashboard holds their HR role's. Members with only other dashboards get 403; everyone else,
 * and any company of another module, gets 404.
 */
export async function hrContext(req: Request, _res: Response, next: NextFunction) {
  try {
    const companyId = idParam(req, "companyId");
    const userId = req.user!.id;
    const company = await prisma.company.findFirst({ where: { id: companyId, module: "HR" }, select: { ownerId: true } });
    let permissions: readonly string[] | undefined = company?.ownerId === userId ? ALL_PERMISSIONS : undefined;
    if (company && !permissions) {
      const { members, link } = await withTenant(companyId, async (tx) => ({
        members: await tx.hrMember.findMany({ where: { companyId, userId }, include: { role: true } }),
        link: await tx.hrEmployee.findFirst({ where: { companyId, userId }, select: { employee: { select: { status: true } } } }),
      }));
      permissions = members.find((m) => m.dashboard === "HR")?.role.permissions;
      if (!permissions && members.length) throw AppError.forbidden("Your access to this company does not include the HR side.");
      if (permissions && link && link.employee.status !== "ACTIVE") throw AppError.forbidden("Your employee record is not active.");
    }
    if (!permissions) throw AppError.notFound("Company not found.");
    req.permissions = new Set(permissions);
    req.isOwner = company!.ownerId === userId;
    req.ctx = { user: req.user!, companyId, ip: req.ip };
    next();
  } catch (err) {
    next(err);
  }
}

export function assertCan(req: Request, permission: Permission) {
  if (!req.permissions?.has(permission)) throw AppError.forbidden();
}

/** Route guard. */
export const can = (permission: Permission): RequestHandler => (req, _res, next) =>
  next(req.permissions?.has(permission) ? undefined : AppError.forbidden());
