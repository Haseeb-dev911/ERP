import type { Response } from "express";
import { handle, idParam, parse, send } from "../../../../src/shared/http";
import { z } from "zod";
import { printingService as service } from "./printing.service";
import { settingsSchema, signatureSchema, signatureUpdateSchema, templateSchema, templateUpdateSchema } from "./printing.validation";

const pdf = (res: Response, file: Buffer, name: string) => res.type("application/pdf").set("Content-Disposition", `inline; filename="${name}"`).send(file);
const templateQuery = z.object({ template: z.uuid().optional() });

export const templates = handle(async (req, res) => send(res, await service.templates(req.ctx!)));
export const defaults = handle(async (_req, res) => send(res, service.defaults()));
export const template = handle(async (req, res) => send(res, await service.template(req.ctx!, idParam(req))));
export const create = handle(async (req, res) => send(res, await service.create(req.ctx!, parse(templateSchema, req.body)), "Saved.", 201));
export const update = handle(async (req, res) => send(res, await service.update(req.ctx!, idParam(req), parse(templateUpdateSchema, req.body)), "Saved."));
export const copy = handle(async (req, res) => send(res, await service.copy(req.ctx!, idParam(req)), "Copied.", 201));
export const remove = handle(async (req, res) => send(res, await service.remove(req.ctx!, idParam(req)), "Deleted."));
export const preview = handle(async (req, res) => pdf(res, await service.preview(req.ctx!, parse(settingsSchema, req.body)), "preview.pdf"));
export const payslip = handle(async (req, res) =>
  pdf(res, await service.payslips(req.ctx!, idParam(req), idParam(req, "payslipId"), parse(templateQuery, req.query).template), "payslip.pdf"));
export const allPayslips = handle(async (req, res) =>
  pdf(res, await service.payslips(req.ctx!, idParam(req), undefined, parse(templateQuery, req.query).template), "payslips.pdf"));

export const signatures = handle(async (req, res) => send(res, await service.signatures(req.ctx!)));
export const signatureImage = handle(async (req, res) => {
  const row = await service.signatureImage(req.ctx!, idParam(req));
  res.type(row.mime).send(Buffer.from(row.image));
});
export const addSignature = handle(async (req, res) => send(res, await service.addSignature(req.ctx!, parse(signatureSchema, req.body)), "Saved.", 201));
export const updateSignature = handle(async (req, res) => send(res, await service.updateSignature(req.ctx!, idParam(req), parse(signatureUpdateSchema, req.body)), "Saved."));
export const removeSignature = handle(async (req, res) => send(res, await service.removeSignature(req.ctx!, idParam(req)), "Deleted."));
