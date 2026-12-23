import { z } from "zod";
import { required } from "../../../../src/shared/validation";

const flags = { incomeTax: z.boolean(), socialSecurity: z.boolean(), eobi: z.boolean() };

export const createSchema = z
  .strictObject({
    kind: z.enum(["EARNING", "DEDUCTION"]),
    name: required(80),
    accountId: z.uuid("Select an account."),
    deductionType: z.enum(["PRE_TAX", "POST_TAX"]).optional(),
    incomeTax: flags.incomeTax.default(false),
    socialSecurity: flags.socialSecurity.default(false),
    eobi: flags.eobi.default(false),
    medicalExempt: z.boolean().default(false),
  })
  .refine((v) => v.kind !== "DEDUCTION" || v.deductionType, { path: ["deductionType"], message: "Choose pre-tax or post-tax." });

export const updateSchema = z.strictObject({
  name: required(80).optional(),
  accountId: z.uuid().optional(),
  deductionType: z.enum(["PRE_TAX", "POST_TAX"]).optional(),
  incomeTax: flags.incomeTax.optional(),
  socialSecurity: flags.socialSecurity.optional(),
  eobi: flags.eobi.optional(),
  medicalExempt: z.boolean().optional(),
  active: z.boolean().optional(),
});
