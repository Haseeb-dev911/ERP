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

/** The company logo, for the printed page. Before "/:key", which would take "logo" for a report. */
reportsRouter.get("/logo", handle(async (req, res) => {
  const logo = await service.logo(req.ctx!);
  res.set("Cache-Control", "private, no-store").type(logo.mime).send(Buffer.from(logo.image));
}));

reportsRouter.get("/", handle(async (req, res) => send(res, await service.catalogue(req.ctx!, req.permissions!))));
reportsRouter.get("/:key", handle(async (req, res) => send(res, await service.run(req.ctx!, key(req), req.permissions!, criteria(req)))));

reportsRouter.get("/:key/export", heavyLimiter, handle(async (req, res) => {
  assertCan(req, "reports.export");
  const type = parse(format, req.query.format);
  const report = await service.run(req.ctx!, key(req), req.permissions!, criteria(req));
  const heading = { ...report.layout!.header, logo: report.layout!.header.logo ? (await service.logo(req.ctx!)).image : undefined };
  const file = type === "pdf" ? await reportPdf(report, heading) : await reportWorkbook(report, heading);
  res.set("Cache-Control", "private, no-store").attachment(`${report.key}-${report.printedOn}.${type}`).send(file);
}));

reportsRouter.put("/:key/settings", can("settings.manage"), handle(async (req, res) =>
  send(res, await service.saveSettings(req.ctx!, key(req), parse(reportSettingsSchema, req.body)), "Saved.")));
reportsRouter.delete("/:key/settings", can("settings.manage"), handle(async (req, res) =>
  send(res, await service.saveSettings(req.ctx!, key(req), null), "Default restored.")));
