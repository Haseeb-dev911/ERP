import { Router } from "express";
import { handle, idParam, parse, send } from "../../../../src/shared/http";
import { can } from "../../shared/context";
import {
  calendarQuery, calendarService as calendar, deleteDocumentsSchema, documentSchema, documentsService as documents, kudosSchema, kudosService as kudos, periodQuery, teamQuery,
} from "./engagement.service";

export const engagementRouter = Router({ mergeParams: true });

engagementRouter.get("/calendar", can("calendar.view"), handle(async (req, res) =>
  send(res, await calendar.year(req.ctx!, parse(calendarQuery, req.query), req.permissions!.has("leaves.view")))));
engagementRouter.get("/calendar/team", can("calendar.view"), handle(async (req, res) =>
  send(res, await calendar.team(req.ctx!, req.permissions!.has("leaves.view"), parse(teamQuery, req.query).start))));

engagementRouter.get("/kudos", can("kudos.view"), handle(async (req, res) => send(res, await kudos.list(req.ctx!))));
engagementRouter.get("/kudos/leaderboard", can("kudos.view"), handle(async (req, res) => send(res, await kudos.leaderboard(req.ctx!, parse(periodQuery, req.query).period))));
engagementRouter.post("/kudos", can("kudos.manage"), handle(async (req, res) => send(res, await kudos.create(req.ctx!, parse(kudosSchema, req.body)), "Kudos sent.", 201)));
engagementRouter.put("/kudos/:id", can("kudos.manage"), handle(async (req, res) => send(res, await kudos.update(req.ctx!, idParam(req), parse(kudosSchema, req.body)), "Saved.")));
engagementRouter.delete("/kudos/:id", can("kudos.manage"), handle(async (req, res) => send(res, await kudos.remove(req.ctx!, idParam(req)), "Deleted.")));

engagementRouter.get("/documents", can("documents.view"), handle(async (req, res) => send(res, await documents.list(req.ctx!))));
engagementRouter.post("/documents", can("documents.manage"), handle(async (req, res) =>
  send(res, await documents.save(req.ctx!, parse(documentSchema, req.body)), "Document saved.", 201)));
engagementRouter.post("/documents/delete", can("documents.manage"), handle(async (req, res) =>
  send(res, await documents.removeMany(req.ctx!, parse(deleteDocumentsSchema, req.body).ids), "Deleted.")));
engagementRouter.put("/documents/:id", can("documents.manage"), handle(async (req, res) =>
  send(res, await documents.save(req.ctx!, parse(documentSchema, req.body), idParam(req)), "Saved.")));
engagementRouter.post("/documents/:id/read", can("documents.view"), handle(async (req, res) => send(res, await documents.markRead(req.ctx!, idParam(req)), "Marked as read.")));
engagementRouter.delete("/documents/:id", can("documents.manage"), handle(async (req, res) => send(res, await documents.remove(req.ctx!, idParam(req)), "Deleted.")));
