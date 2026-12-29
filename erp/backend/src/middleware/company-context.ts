import type { NextFunction, Request, Response } from "express";
import { prisma } from "../database/prisma";
import { AppError } from "../shared/errors";
import { idParam } from "../shared/http";

/**
 * Resolves the tenant of a payroll request from the URL. Only its owner gets in; anyone else gets 404, never
 * a hint that it exists. An HR company runs the same payroll on its own employees, so it is let in too.
 */
export async function companyContext(req: Request, _res: Response, next: NextFunction) {
  try {
    const companyId = idParam(req, "companyId");
    const company = await prisma.company.findFirst({ where: { id: companyId, ownerId: req.user!.id, module: { in: ["PAYROLL", "HR"] } }, select: { id: true } });
    if (!company) throw AppError.notFound("Company not found.");
    req.ctx = { user: req.user!, companyId, ip: req.ip };
    next();
  } catch (err) {
    next(err);
  }
}
