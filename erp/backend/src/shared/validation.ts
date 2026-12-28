import { z } from "zod";

/** Money and quantities travel as strings; numbers are accepted and converted. */
export const decimal = z
  .union([z.string(), z.number()])
  .transform(String)
  .pipe(z.string().trim().regex(/^\d{1,11}(\.\d{1,4})?$/, "Enter a positive number."));

// One check per value, so a bad date is reported once. z.iso.date also rejects 30 February.
export const date = z.string().min(1, "Required.").pipe(z.iso.date("Use a valid date.")).transform((v) => new Date(v));

/** A money amount: not negative, at most two decimal places. */
export const amount = decimal.refine((v) => /^\d+(\.\d{1,2})?$/.test(v), "Use at most 2 decimal places.");

export const text = (max = 120) => z.string().trim().max(max);
export const required = (max = 120) => text(max).min(1, "Required.");
/** Empty string means "not provided". */
export const optional = (max = 120) => text(max).optional().transform((v) => v || null);
export const optionalDate = z.string().optional().transform((v) => v || null).pipe(z.iso.date("Use a valid date.").transform((v) => new Date(v)).nullable());
