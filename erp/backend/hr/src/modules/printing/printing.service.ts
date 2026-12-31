import type { z } from "zod";
import { withTenant, type Tx } from "../../../../src/database/prisma";
import { audit } from "../../../../src/shared/audit";
import { AppError } from "../../../../src/shared/errors";
import type { Ctx } from "../../../../src/shared/http";
import { businessDetails, BUSINESS_FIELDS } from "../../shared/letterhead";
import { getSettings } from "../../shared/settings";
import { today } from "../../shared/time";
import { printData, type PrintData } from "./printing.data";
import { renderDocument } from "./printing.pdf";
import {
  DEFINITIONS, DOCUMENTS, EMPLOYEE_FIELDS, LISTED_FIELDS, OPEN_FIELDS, defaultSettings, settingsSchema,
  type DocumentKind, type PrintQuery, type PrintSettings, type templateSchema, type templateUpdateSchema,
} from "./printing.schema";

async function find(tx: Tx, companyId: string, id: string) {
  const row = await tx.hrPrintTemplate.findFirst({ where: { companyId, id } });
  if (!row) throw AppError.notFound("Template not found.");
  return row;
}

async function clearDefault(tx: Tx, companyId: string, document: string, isDefault?: boolean) {
  if (isDefault) await tx.hrPrintTemplate.updateMany({ where: { companyId, document }, data: { isDefault: false } });
}

/** A signature must be one of this company's, so a template cannot point at another's. */
async function assertSignatures(tx: Tx, companyId: string, settings?: PrintSettings) {
  const ids = [...new Set(settings?.signatures.flatMap((s) => s.signatureId ?? []) ?? [])];
  if (ids.length && (await tx.signature.count({ where: { companyId, id: { in: ids } } })) !== ids.length) {
    throw AppError.badRequest("Select a signature from the list.", [{ field: "signatures", message: "Unknown signature." }]);
  }
}

async function render(tx: Tx, companyId: string, document: DocumentKind, settings: PrintSettings, data: PrintData) {
  const { values, logo } = await businessDetails(tx, companyId);
  const ids = settings.signatures.flatMap((s) => (s.show && s.signatureId ? [s.signatureId] : []));
  const signatures = await tx.signature.findMany({ where: { companyId, id: { in: ids }, active: true } });
  return renderDocument(document, settings, data, { business: values, logo, signatures: new Map(signatures.map((s) => [s.id, s.image])) });
}

/** Made-up figures for the designer's preview, so no employee's data is needed to lay a page out. */
function sample(document: DocumentKind): PrintData {
  const def = DEFINITIONS[document];
  const value = (key: string) => (/date/i.test(key) ? "2026-01-15" : /amount|tax|total|units|allowance|consumed/i.test(key) ? "1.00" : "Sample");
  return {
    subject: "preview",
    employee: Object.fromEntries(Object.keys(EMPLOYEE_FIELDS).map((key) => [key, value(key)])),
    rows: [1, 2, 3].map(() => Object.fromEntries(Object.keys(def.columns).map((key) => [key, value(key)]))),
    summary: Object.fromEntries(Object.keys(def.summary).map((key) => [key, "3"])),
  };
}

export const printingService = {
  /** What the designer chooses from. */
  options: (ctx: Ctx) =>
    withTenant(ctx.companyId, async (tx) => ({
      documents: DOCUMENTS.map((key) => {
        const { label, columns, summary } = DEFINITIONS[key];
        return { key, label, columns, summary, defaults: defaultSettings(key) };
      }),
      employeeFields: EMPLOYEE_FIELDS,
      businessFields: BUSINESS_FIELDS,
      signatures: await tx.signature.findMany({ where: { companyId: ctx.companyId, active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    })),

  templates: (ctx: Ctx) =>
    withTenant(ctx.companyId, (tx) => tx.hrPrintTemplate.findMany({ where: { companyId: ctx.companyId }, orderBy: [{ document: "asc" }, { name: "asc" }] })),

  create: (ctx: Ctx, input: z.output<typeof templateSchema>) =>
    withTenant(ctx.companyId, async (tx) => {
      await assertSignatures(tx, ctx.companyId, input.settings);
      await clearDefault(tx, ctx.companyId, input.document, input.isDefault);
      const row = await tx.hrPrintTemplate.create({ data: { ...input, settings: input.settings ?? defaultSettings(input.document), companyId: ctx.companyId } });
      await audit(tx, ctx, "Created", `print template ${row.name}`, "Created print template");
      return row;
    }),

  update: (ctx: Ctx, id: string, input: z.output<typeof templateUpdateSchema>) =>
    withTenant(ctx.companyId, async (tx) => {
      const current = await find(tx, ctx.companyId, id);
      await assertSignatures(tx, ctx.companyId, input.settings);
      await clearDefault(tx, ctx.companyId, current.document, input.isDefault);
      await tx.hrPrintTemplate.updateMany({ where: { companyId: ctx.companyId, id }, data: input });
      await audit(tx, ctx, "Updated", `print template ${input.name ?? current.name}`, "Updated print template");
    }),

  copy: (ctx: Ctx, id: string) =>
    withTenant(ctx.companyId, async (tx) => {
      const { document, name, settings } = await find(tx, ctx.companyId, id);
      const taken = new Set((await tx.hrPrintTemplate.findMany({ where: { companyId: ctx.companyId, document }, select: { name: true } })).map((t) => t.name));
      let next = `${name} copy`;
      for (let i = 2; taken.has(next); i++) next = `${name} copy ${i}`;
      await tx.hrPrintTemplate.create({ data: { companyId: ctx.companyId, document, name: next, settings: settings as object } });
    }),

  remove: (ctx: Ctx, id: string) =>
    withTenant(ctx.companyId, async (tx) => {
      const row = await find(tx, ctx.companyId, id);
      await tx.hrPrintTemplate.deleteMany({ where: { companyId: ctx.companyId, id } });
      await audit(tx, ctx, "Deleted", `print template ${row.name}`, "Deleted print template");
    }),

  preview: (ctx: Ctx, document: DocumentKind, settings: PrintSettings) =>
    withTenant(ctx.companyId, async (tx) => {
      await assertSignatures(tx, ctx.companyId, settings);
      return render(tx, ctx.companyId, document, settings, sample(document));
    }),

  print: (ctx: Ctx, document: DocumentKind, query: PrintQuery, permissions: ReadonlySet<string>) =>
    withTenant(ctx.companyId, async (tx) => {
      const companyId = ctx.companyId;
      const data = await printData(tx, companyId, document, query);
      if (!permissions.has("profile.view")) {
        for (const key of Object.keys(data.employee)) {
          if (!OPEN_FIELDS.has(key) && !(permissions.has("employees.view") && LISTED_FIELDS.has(key))) delete data.employee[key];
        }
      }
      data.employee.printedBy = ctx.user.name;
      data.employee.printedOn = today((await getSettings(tx, companyId)).timeZone);
      const template = await tx.hrPrintTemplate.findFirst({
        where: { companyId, document, active: true, ...(query.templateId ? { id: query.templateId } : { isDefault: true }) },
      });
      if (query.templateId && !template) throw AppError.notFound("Template not found.");
      const settings = template ? settingsSchema.parse(template.settings) : defaultSettings(document);
      await audit(tx, ctx, "Action", data.subject, "Generated a printed document");
      return render(tx, companyId, document, settings, data);
    }),
};
