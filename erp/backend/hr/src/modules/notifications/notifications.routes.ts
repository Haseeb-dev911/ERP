import { Router, type NextFunction, type Request, type Response } from "express";
import { prisma, withTenant } from "../../../../src/database/prisma";
import { AppError } from "../../../../src/shared/errors";
import { handle, idParam, send } from "../../../../src/shared/http";

/**
 * The signed-in person's own notifications in one HR company, whichever dashboards they have.
 * Every query is narrowed to their user id, so no request can name someone else's.
 */
export const notificationsRouter = Router({ mergeParams: true });

async function member(req: Request, _res: Response, next: NextFunction) {
  try {
    const companyId = idParam(req, "companyId");
    const userId = req.user!.id;
    const company = await prisma.company.findFirst({ where: { id: companyId, module: "HR" }, select: { ownerId: true } });
    const belongs = !!company && (company.ownerId === userId || (await withTenant(companyId, (tx) => tx.hrMember.count({ where: { companyId, userId } }))) > 0);
    if (!belongs) throw AppError.notFound("Company not found.");
    req.ctx = { user: req.user!, companyId, ip: req.ip };
    next();
  } catch (err) {
    next(err);
  }
}
notificationsRouter.use(member);

const own = (req: Request) => ({ companyId: req.ctx!.companyId, userId: req.ctx!.user.id });

notificationsRouter.get("/", handle(async (req, res) => send(res, await withTenant(req.ctx!.companyId, async (tx) => ({
  unread: await tx.hrNotification.count({ where: { ...own(req), readAt: null } }),
  items: await tx.hrNotification.findMany({
    where: own(req), orderBy: { createdAt: "desc" }, take: 50, select: { id: true, kind: true, title: true, body: true, readAt: true, createdAt: true },
  }),
})))));

notificationsRouter.post("/read", handle(async (req, res) => send(res, await withTenant(req.ctx!.companyId, async (tx) => ({
  read: (await tx.hrNotification.updateMany({ where: { ...own(req), readAt: null }, data: { readAt: new Date() } })).count,
})), "Marked as read.")));
