import { Router, type Request } from "express";
import { z } from "zod";
import { handle, parse, send } from "../../../../src/shared/http";
import { assertCan, can } from "../../shared/context";
import { heavyLimiter } from "../../shared/limits";
import { reportPdf, reportWorkbook } from "./reports.export";
import { criteriaSchema, reportSettingsSchema, reportsService as service } from "./reports.service";

export const reportsRouter = Router({ mergeParams: true });
reportsRouter.use(can("reports.view"));

const key = (req: Request) => String(req.params.key);
/** A select left on "All" arrives as an empty string. */
const criteria = (req: Request) => parse(criteriaSchema, Object.fromEntries(Object.entries(req.query).filter(([, v]) => v !== "")));
const format = z.enum(["xlsx", "pdf"], "Choose xlsx or pdf.");

reportsRouter.get("/", handle(async (req, res) => send(res, await service.catalogue(req.ctx!, req.permissions!))));
reportsRouter.get("/:key", handle(async (req, res) => send(res, await service.run(req.ctx!, key(req), req.permissions!, criteria(req)))));

reportsRouter.get("/:key/export", heavyLimiter, handle(async (req, res) => {
  assertCan(req, "reports.export");
  const type = parse(format, req.query.format);
  const report = await service.run(req.ctx!, key(req), req.permissions!, criteria(req));
  const file = type === "pdf" ? await reportPdf(report, await service.heading(req.ctx!)) : await reportWorkbook(report);
  res.set("Cache-Control", "private, no-store").attachment(`${report.key}-${report.printedOn}.${type}`).send(file);
}));

reportsRouter.put("/:key/settings", can("settings.manage"), handle(async (req, res) =>
  send(res, await service.saveSettings(req.ctx!, key(req), parse(reportSettingsSchema, req.body)), "Saved.")));
reportsRouter.delete("/:key/settings", can("settings.manage"), handle(async (req, res) =>
  send(res, await service.saveSettings(req.ctx!, key(req), null), "Default restored.")));
