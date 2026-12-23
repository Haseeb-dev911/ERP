import type { z } from "zod";
import type { Tx } from "../../../../src/database/prisma";
import type { schemesSchema, slabsSchema, statutorySchema } from "./rates.validation";

export const ratesRepository = {
  statutory: (tx: Tx, companyId: string) => tx.statutorySetting.findUnique({ where: { companyId } }),
  slabs: (tx: Tx, companyId: string, taxYear: number) =>
    tx.taxSlab.findMany({ where: { companyId, taxYear }, orderBy: { fromAmount: "asc" } }),
  schemes: (tx: Tx, companyId: string) => tx.socialSecurityScheme.findMany({ where: { companyId }, orderBy: { province: "asc" } }),
  saveStatutory: (tx: Tx, companyId: string, data: z.output<typeof statutorySchema>) =>
    tx.statutorySetting.upsert({ where: { companyId }, create: { ...data, companyId }, update: data }),
  replaceSlabs: async (tx: Tx, companyId: string, { taxYear, slabs }: z.output<typeof slabsSchema>) => {
    await tx.taxSlab.deleteMany({ where: { companyId, taxYear } });
    await tx.taxSlab.createMany({ data: slabs.map((s) => ({ ...s, companyId, taxYear })) });
  },
  saveSchemes: async (tx: Tx, companyId: string, { schemes }: z.output<typeof schemesSchema>) => {
    for (const s of schemes) {
      await tx.socialSecurityScheme.upsert({
        where: { companyId_province: { companyId, province: s.province } },
        create: { ...s, companyId },
        update: s,
      });
    }
  },
};
