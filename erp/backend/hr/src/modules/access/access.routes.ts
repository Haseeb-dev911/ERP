import { Router, type Request } from "express";
import { handle, idParam, parse, send } from "../../../../src/shared/http";
import { can } from "../../shared/context";
import { heavyLimiter } from "../../shared/limits";
import { accessService as service } from "./access.service";
import { changeSchema, inviteSchema, scopeSchema } from "./access.validation";

/** Who may open the company. Everything here needs "Manage users and roles". */
export const accessRouter = Router({ mergeParams: true });
const manage = can("roles.manage");

/** The guards on who may hand out what need the sender's own permissions. */
const actor = (req: Request) => ({ isOwner: !!req.isOwner, held: req.permissions! });
const delivery = (sent: boolean, done: string) => (sent ? done : "Saved, but the email could not be sent. Use Resend.");

accessRouter.get("/users", manage, handle(async (req, res) => send(res, await service.people(req.ctx!))));
accessRouter.put("/users/:userId/access", manage, handle(async (req, res) =>
  send(res, await service.change(req.ctx!, actor(req), idParam(req, "userId"), parse(changeSchema, req.body).access), "Access updated.")));
accessRouter.delete("/users/:userId/access", manage, handle(async (req, res) =>
  send(res, await service.remove(req.ctx!, !!req.isOwner, idParam(req, "userId")), "Access removed.")));

accessRouter.get("/invitations", manage, handle(async (req, res) => send(res, await service.invitations(req.ctx!))));
accessRouter.post("/invitations", heavyLimiter, manage, handle(async (req, res) => {
  const result = await service.invite(req.ctx!, actor(req), parse(inviteSchema, req.body));
  send(res, result, delivery(result.emailSent, result.status === "INVITED" ? "Invitation sent." : "Access given."), 201);
}));
accessRouter.post("/invitations/:id/resend", heavyLimiter, manage, handle(async (req, res) => {
  const result = await service.resend(req.ctx!, !!req.isOwner, idParam(req));
  send(res, result, delivery(result.emailSent, "Invitation sent again."));
}));
accessRouter.delete("/invitations/:id", manage, handle(async (req, res) =>
  send(res, await service.revoke(req.ctx!, !!req.isOwner, idParam(req)), "Invitation revoked.")));

accessRouter.get("/employees/:employeeId/access", manage, handle(async (req, res) =>
  send(res, await service.employee(req.ctx!, idParam(req, "employeeId")))));
accessRouter.put("/employees/:employeeId/manager-scope", manage, handle(async (req, res) =>
  send(res, await service.saveScope(req.ctx!, actor(req), idParam(req, "employeeId"), parse(scopeSchema, req.body)), "Saved.")));
