import type { NextFunction, Request, RequestHandler, Response } from "express";
import { prisma, withTenant } from "../../../src/database/prisma";
import { AppError } from "../../../src/shared/errors";
import { idParam } from "../../../src/shared/http";
import { ALL_PERMISSIONS, type Permission } from "./permissions";

declare module "express-serve-static-core" {
  interface Request {
    permissions?: ReadonlySet<string>;
    /** The company's owner, who alone can use payroll until invitations exist. */
    isOwner?: boolean;
  }
}

/**
 * Resolves the HR company from the URL. Its owner holds every permission; a member holds their
 * role's. Everyone else, and any company of another module, gets 404.
 */
export async function hrContext(req: Request, _res: Response, next: NextFunction) {
  try {
    const companyId = idParam(req, "companyId");
    const userId = req.user!.id;
    const company = await prisma.company.findFirst({ where: { id: companyId, module: "HR" }, select: { ownerId: true } });
    let permissions: readonly string[] | undefined = company?.ownerId === userId ? ALL_PERMISSIONS : undefined;
    if (company && !permissions) {
      permissions = await withTenant(companyId, async (tx) =>
        (await tx.hrMember.findUnique({ where: { companyId_userId: { companyId, userId } }, include: { role: true } }))?.role.permissions);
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
