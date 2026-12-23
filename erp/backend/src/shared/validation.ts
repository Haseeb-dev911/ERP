import { z } from "zod";

/** Money and quantities travel as strings; numbers are accepted and converted. */
export const decimal = z
  .union([z.string(), z.number()])
  .transform(String)
  .pipe(z.string().trim().regex(/^\d{1,11}(\.\d{1,4})?$/, "Enter a positive number."));

export const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid date.")
  .refine((v) => !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v), "Use a valid date.")
  .transform((v) => new Date(v));

export const text = (max = 120) => z.string().trim().max(max);
export const required = (max = 120) => text(max).min(1, "Required.");
/** Empty string means "not provided". */
export const optional = (max = 120) => text(max).optional().transform((v) => v || null);
export const optionalDate = z.union([date, z.literal("")]).optional().transform((v) => v || null);
