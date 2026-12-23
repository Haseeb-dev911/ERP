import type { NextFunction, Request, Response } from "express";
import { prisma } from "../database/prisma";
import { AppError } from "../shared/errors";
import { idParam } from "../shared/http";
import { ALL_PERMISSIONS } from "../shared/permissions";

const plain = (ip = "") => ip.replace(/^::ffff:/, "");
/** An empty list means no restriction. */
export const ipAllowed = (allowed: string[], ip?: string) => !allowed.length || allowed.includes(plain(ip));

/** Resolves the tenant from the URL. Non-members get 404, never a hint that it exists. */
export async function companyContext(req: Request, _res: Response, next: NextFunction) {
  try {
    const companyId = idParam(req, "companyId");
    const membership = await prisma.membership.findFirst({
      where: { companyId, userId: req.user!.id, active: true, company: { module: "PAYROLL" } },
      include: { role: true },
    });
    if (!membership) throw AppError.notFound("Company not found.");
    if (!ipAllowed(membership.allowedIps, req.ip)) throw AppError.forbidden("Access from this network is not allowed for your account.", "IP_RESTRICTED");
    req.ctx = {
      user: req.user!,
      companyId,
      userType: membership.userType,
      permissions: new Set(membership.userType === "ADMIN" ? ALL_PERMISSIONS : (membership.role?.permissions ?? [])),
      ip: req.ip,
    };
    next();
  } catch (err) {
    next(err);
  }
}

/** Passes when the user holds any of the listed permissions. */
export const can = (...permissions: string[]) => (req: Request, _res: Response, next: NextFunction) =>
  next(permissions.some((p) => req.ctx?.permissions.has(`payroll.${p}`)) ? undefined : AppError.forbidden());
