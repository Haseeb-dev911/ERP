import { handle, idParam, parse, send } from "../../../../src/shared/http";
import { PERMISSIONS } from "../../../../src/shared/permissions";
import { accessService as service } from "./access.service";
import { roleSchema, userSchema, userUpdateSchema } from "./access.validation";

export const me = handle(async (req, res) =>
  send(res, { ...req.ctx!.user, userType: req.ctx!.userType, permissions: [...req.ctx!.permissions] }));
export const catalogue = handle(async (_req, res) => send(res, PERMISSIONS));
export const users = handle(async (req, res) => send(res, await service.users(req.ctx!)));
export const addUser = handle(async (req, res) => send(res, await service.addUser(req.ctx!, parse(userSchema, req.body)), "Invitation sent.", 201));
export const updateUser = handle(async (req, res) => send(res, await service.updateUser(req.ctx!, idParam(req), parse(userUpdateSchema, req.body)), "Saved."));
export const removeUser = handle(async (req, res) => send(res, await service.removeUser(req.ctx!, idParam(req)), "User removed."));
export const resendInvite = handle(async (req, res) => send(res, await service.resendInvite(req.ctx!, idParam(req)), "Invitation sent."));
export const roles = handle(async (req, res) => send(res, await service.roles(req.ctx!)));
export const addRole = handle(async (req, res) => send(res, await service.saveRole(req.ctx!, parse(roleSchema, req.body)), "Saved.", 201));
export const updateRole = handle(async (req, res) => send(res, await service.saveRole(req.ctx!, parse(roleSchema, req.body), idParam(req)), "Saved."));
export const removeRole = handle(async (req, res) => send(res, await service.removeRole(req.ctx!, idParam(req)), "Deleted."));
