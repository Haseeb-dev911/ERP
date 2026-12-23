import { z } from "zod";
import { date, decimal } from "../../../../src/shared/validation";

export const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Select a month.").transform((v) => new Date(`${v}-01`));

export const updateSchema = z.strictObject({
  unpaidDays: decimal.refine((v) => Number(v) <= 31, "Cannot exceed 31 days."),
  lateAllowed: z.coerce.number().int().min(0).max(31),
  lateActual: z.coerce.number().int().min(0).max(99),
});

export const batchSchema = z.strictObject({
  month,
  recordDate: date,
  rows: z
    .array(z.strictObject({
      employeeId: z.uuid(),
      unpaidDays: decimal.refine((v) => Number(v) <= 31, "Cannot exceed 31 days."),
      lateAllowed: z.coerce.number().int().min(0).max(31),
      lateActual: z.coerce.number().int().min(0).max(99),
    }))
    .min(1, "Enter at least one employee.")
    .max(2000),
});
