import { withTenant, type Tx } from "../../../../src/database/prisma";
import { audit } from "../../../../src/shared/audit";
import { AppError } from "../../../../src/shared/errors";
import type { Ctx } from "../../../../src/shared/http";
import { decodeImage } from "../../shared/image";
import { businessSchema, type Business } from "./business.validation";

export async function businessOf(tx: Tx, companyId: string): Promise<Business> {
  const company = await tx.company.findUniqueOrThrow({ where: { id: companyId } });
  return businessSchema.parse({ businessName: company.name, ...(company.business as object) });
}

export const businessService = {
  get: (ctx: Ctx) =>
    withTenant(ctx.companyId, async (tx) => ({
      ...(await businessOf(tx, ctx.companyId)),
      hasLogo: !!(await tx.logo.findUnique({ where: { companyId: ctx.companyId }, select: { companyId: true } })),
    })),
  save: (ctx: Ctx, input: Business) =>
    withTenant(ctx.companyId, async (tx) => {
      await tx.company.update({ where: { id: ctx.companyId }, data: { business: input } });
      await audit(tx, ctx, "Updated", "business information", "Updated business information");
    }),
  logo: (ctx: Ctx) =>
    withTenant(ctx.companyId, async (tx) => {
      const logo = await tx.logo.findUnique({ where: { companyId: ctx.companyId } });
      if (!logo) throw AppError.notFound("No logo.");
      return logo;
    }),
  saveLogo: (ctx: Ctx, dataUrl: string) => {
    const file = decodeImage(dataUrl, 1024 * 1024);
    return withTenant(ctx.companyId, async (tx) => {
      await tx.logo.upsert({ where: { companyId: ctx.companyId }, create: { companyId: ctx.companyId, ...file }, update: file });
      await audit(tx, ctx, "Updated", "logo", "Updated the logo");
    });
  },
  removeLogo: (ctx: Ctx) =>
    withTenant(ctx.companyId, async (tx) => {
      await tx.logo.deleteMany({ where: { companyId: ctx.companyId } });
      await audit(tx, ctx, "Deleted", "logo", "Removed the logo");
    }),
};
