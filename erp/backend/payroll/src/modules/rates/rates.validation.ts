import { z } from "zod";
import { decimal } from "../../../../src/shared/validation";
import { PROVINCES } from "../../setup";

const percent = decimal.refine((v) => Number(v) <= 100, "Cannot exceed 100%.");

export const statutorySchema = z.strictObject({
  eobiWageBase: decimal,
  eobiEmployeeRate: percent,
  eobiEmployerRate: percent,
  pfEmployeeRate: percent,
  pfEmployerRate: percent,
  // 0 means the number of calendar days in the payroll month.
  unpaidDayDivisor: z.coerce.number().int().min(0).max(31),
});

export const slabsSchema = z
  .strictObject({
    taxYear: z.coerce.number().int().min(2000).max(2100),
    slabs: z
      .array(z.strictObject({
        fromAmount: decimal,
        toAmount: z.union([decimal, z.literal(""), z.null()]).optional().transform((v) => v || null),
        fixedTax: decimal,
        ratePercent: percent,
      }))
      .max(30),
  })
  .superRefine(({ slabs }, ctx) => {
    slabs.forEach((s, i) => {
      const bad = (field: "fromAmount" | "toAmount", message: string) => ctx.addIssue({ code: "custom", path: ["slabs", i, field], message });
      if (s.toAmount && Number(s.toAmount) <= Number(s.fromAmount)) bad("toAmount", "'To' must be greater than 'From'.");
      const prev = slabs[i - 1];
      if (prev && (!prev.toAmount || Number(s.fromAmount) < Number(prev.toAmount))) bad("fromAmount", "Slabs must be in order and must not overlap.");
    });
  });

export const schemesSchema = z.strictObject({
  schemes: z
    .array(z.strictObject({
      province: z.enum(PROVINCES),
      active: z.boolean(),
      type: z.enum(["FLAT_RATE", "FIXED"]),
      employeeRate: percent,
      employerRate: percent,
      wageCeiling: decimal,
      employeeAmount: decimal,
      employerAmount: decimal,
    }))
    .max(PROVINCES.length),
});
