import type { z } from "zod";
import { withTenant, type Tx } from "../../../../src/database/prisma";
import { cache, companyScope, TTL } from "../../../../src/infrastructure/cache/cache.service";
import { audit } from "../../../../src/shared/audit";
import { AppError } from "../../../../src/shared/errors";
import type { Ctx } from "../../../../src/shared/http";
import { decodeImage } from "../../shared/image";
import { businessOf } from "../business/business.service";
import { renderPayslips, type SlipData } from "./pdf";
import { DEFAULT_SETTINGS, settingsSchema, type Settings, type signatureSchema, type signatureUpdateSchema, type templateSchema, type templateUpdateSchema } from "./printing.validation";

const key = (companyId: string, id: string) => ({ companyId_id: { companyId, id } });

/** Images and business details that a template draws with. */
async function assets(tx: Tx, companyId: string, settings: Settings) {
  const ids = settings.signatures.flatMap((s) => (s.show && s.signatureId ? [s.signatureId] : []));
  const signatures = await tx.signature.findMany({ where: { companyId, id: { in: ids }, active: true } });
  return {
    settings,
    business: await businessOf(tx, companyId),
    logo: (await tx.logo.findUnique({ where: { companyId } }))?.image,
    signatures: new Map(signatures.map((s) => [s.id, s.image])),
  };
}

async function clearDefault(tx: Tx, companyId: string, isDefault?: boolean) {
  if (isDefault) await tx.printTemplate.updateMany({ where: { companyId }, data: { isDefault: false } });
}

export const printingService = {
  templates: (ctx: Ctx) =>
    cache.wrap(companyScope(ctx.companyId), "print-templates", TTL.list, () =>
      withTenant(ctx.companyId, (tx) => tx.printTemplate.findMany({ where: { companyId: ctx.companyId }, orderBy: { name: "asc" } }))),
  defaults: () => DEFAULT_SETTINGS,
  template: (ctx: Ctx, id: string) =>
    withTenant(ctx.companyId, async (tx) => {
      const row = await tx.printTemplate.findFirst({ where: { companyId: ctx.companyId, id } });
      if (!row) throw AppError.notFound("Template not found.");
      return row;
    }),
  create: (ctx: Ctx, input: z.output<typeof templateSchema>) =>
    withTenant(ctx.companyId, async (tx) => {
      await clearDefault(tx, ctx.companyId, input.isDefault);
      const row = await tx.printTemplate.create({ data: { ...input, settings: input.settings ?? DEFAULT_SETTINGS, companyId: ctx.companyId } });
      await audit(tx, ctx, "Created", `print template ${row.name}`, "Created print template");
      return row;
    }),
  update: (ctx: Ctx, id: string, input: z.output<typeof templateUpdateSchema>) =>
    withTenant(ctx.companyId, async (tx) => {
      await clearDefault(tx, ctx.companyId, input.isDefault);
      const row = await tx.printTemplate.update({ where: key(ctx.companyId, id), data: input });
      await audit(tx, ctx, "Updated", `print template ${row.name}`, "Updated print template");
    }),
  copy: (ctx: Ctx, id: string) =>
    withTenant(ctx.companyId, async (tx) => {
      const row = await tx.printTemplate.findFirst({ where: { companyId: ctx.companyId, id } });
      if (!row) throw AppError.notFound("Template not found.");
      await tx.printTemplate.create({ data: { companyId: ctx.companyId, name: `${row.name} copy`, settings: row.settings as object } });
    }),
  remove: (ctx: Ctx, id: string) =>
    withTenant(ctx.companyId, async (tx) => {
      const row = await tx.printTemplate.delete({ where: key(ctx.companyId, id) });
      await audit(tx, ctx, "Deleted", `print template ${row.name}`, "Deleted print template");
    }),

  /** A sample payslip for the designer. */
  preview: (ctx: Ctx, settings: Settings) =>
    withTenant(ctx.companyId, async (tx) => {
      const month = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1));
      return renderPayslips({
        ...(await assets(tx, ctx.companyId, settings)),
        month, periodFrom: month, periodTo: new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + 1, 0)), draft: false,
        slips: [{
          snapshot: { code: "EMP0001", name: "Sample Employee", department: "Finance", designation: "Accountant", cnic: "00000-0000000-0", joiningDate: "2026-01-01", paymentMethod: "Bank transfer" },
          earnings: "110000.00", deductions: "3400.00", net: "106600.00",
          lines: [
            { name: "Basic Salary", kind: "EARNING", amount: "100000.00" }, { name: "House Rent", kind: "EARNING", amount: "10000.00" },
            { name: "Income Tax", kind: "DEDUCTION", amount: "3000.00" }, { name: "EOBI", kind: "DEDUCTION", amount: "400.00" },
            { name: "EOBI", kind: "EMPLOYER", amount: "2000.00" },
          ],
        }],
      });
    }),

  /** One payslip, or all of an approved payroll. */
  payslips: (ctx: Ctx, runId: string, payslipId?: string, templateId?: string) =>
    withTenant(ctx.companyId, async (tx) => {
      const companyId = ctx.companyId;
      const run = await tx.payrollRun.findFirst({
        where: { companyId, id: runId },
        include: { payslips: { where: payslipId ? { id: payslipId } : {}, include: { lines: { orderBy: { code: "asc" } } }, orderBy: { employee: { code: "asc" } } } },
      });
      if (!run || !run.payslips.length) throw AppError.notFound("Payslip not found.");
      if (!payslipId && run.status !== "APPROVED") throw AppError.conflict("Approve the payroll before printing all payslips.");
      const template = await tx.printTemplate.findFirst({ where: { companyId, active: true, ...(templateId ? { id: templateId } : { isDefault: true }) } });
      const settings = template ? settingsSchema.parse(template.settings) : DEFAULT_SETTINGS;
      const slips: SlipData[] = run.payslips.map((p) => ({
        snapshot: p.snapshot as unknown as SlipData["snapshot"],
        earnings: p.earnings.toFixed(2), deductions: p.deductions.toFixed(2), net: p.net.toFixed(2),
        lines: p.lines.map((l) => ({ name: l.name, kind: l.kind, amount: l.amount.toFixed(2) })),
      }));
      await audit(tx, ctx, "Action", `payroll ${run.number}`, `Generated ${slips.length} payslip(s)`);
      return renderPayslips({
        ...(await assets(tx, companyId, settings)),
        month: run.month, periodFrom: run.periodFrom, periodTo: run.periodTo, draft: run.status !== "APPROVED", slips,
      });
    }),

  signatures: (ctx: Ctx) =>
    withTenant(ctx.companyId, (tx) =>
      tx.signature.findMany({ where: { companyId: ctx.companyId }, select: { id: true, name: true, active: true, createdAt: true }, orderBy: { name: "asc" } })),
  signatureImage: (ctx: Ctx, id: string) =>
    withTenant(ctx.companyId, async (tx) => {
      const row = await tx.signature.findFirst({ where: { companyId: ctx.companyId, id } });
      if (!row) throw AppError.notFound("Signature not found.");
      return row;
    }),
  addSignature: (ctx: Ctx, input: z.output<typeof signatureSchema>) => {
    const file = decodeImage(input.image, 2 * 1024 * 1024);
    return withTenant(ctx.companyId, async (tx) => {
      await tx.signature.create({ data: { companyId: ctx.companyId, name: input.name, active: input.active, ...file } });
      await audit(tx, ctx, "Created", `signature ${input.name}`, "Added signature");
    });
  },
  updateSignature: (ctx: Ctx, id: string, input: z.output<typeof signatureUpdateSchema>) =>
    withTenant(ctx.companyId, async (tx) => {
      const row = await tx.signature.update({ where: key(ctx.companyId, id), data: input, select: { name: true } });
      await audit(tx, ctx, "Updated", `signature ${row.name}`, "Updated signature");
    }),
  removeSignature: (ctx: Ctx, id: string) =>
    withTenant(ctx.companyId, async (tx) => {
      const row = await tx.signature.delete({ where: key(ctx.companyId, id), select: { name: true } });
      await audit(tx, ctx, "Deleted", `signature ${row.name}`, "Deleted signature");
    }),
};
