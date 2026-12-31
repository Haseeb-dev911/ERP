import { Router, type Response } from "express";
import { handle, idParam, parse, send } from "../../../../src/shared/http";
import { assertCan, can } from "../../shared/context";
import { heavyLimiter } from "../../shared/limits";
import { DEFINITIONS, documentParam, previewSchema, printQuery, templateSchema, templateUpdateSchema } from "./printing.schema";
import { printingService as service } from "./printing.service";

export const printingRouter = Router({ mergeParams: true });

const pdf = (res: Response, file: Buffer, name: string) =>
  res.set("Cache-Control", "private, no-store").type("application/pdf").set("Content-Disposition", `inline; filename="${name}"`).send(file);

printingRouter.get("/printing/options", can("settings.view"), handle(async (req, res) => send(res, await service.options(req.ctx!))));
printingRouter.get("/printing/templates", can("settings.view"), handle(async (req, res) => send(res, await service.templates(req.ctx!))));
printingRouter.post("/printing/templates", can("settings.manage"), handle(async (req, res) =>
  send(res, await service.create(req.ctx!, parse(templateSchema, req.body)), "Saved.", 201)));
printingRouter.put("/printing/templates/:id", can("settings.manage"), handle(async (req, res) =>
  send(res, await service.update(req.ctx!, idParam(req), parse(templateUpdateSchema, req.body)), "Saved.")));
printingRouter.post("/printing/templates/:id/copy", can("settings.manage"), handle(async (req, res) =>
  send(res, await service.copy(req.ctx!, idParam(req)), "Copied.", 201)));
printingRouter.delete("/printing/templates/:id", can("settings.manage"), handle(async (req, res) =>
  send(res, await service.remove(req.ctx!, idParam(req)), "Deleted.")));
printingRouter.post("/printing/preview", heavyLimiter, can("settings.view"), handle(async (req, res) => {
  const { document, settings } = parse(previewSchema, req.body);
  pdf(res, await service.preview(req.ctx!, document, settings), "preview.pdf");
}));

/** A document shows no more than the person printing it may already see on screen. */
printingRouter.get("/print/:document", heavyLimiter, handle(async (req, res) => {
  const document = parse(documentParam, req.params.document);
  for (const permission of DEFINITIONS[document].permissions) assertCan(req, permission);
  pdf(res, await service.print(req.ctx!, document, parse(printQuery, req.query), req.permissions!), `${document}.pdf`);
}));
