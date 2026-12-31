import { z } from "zod";
import { optional } from "../../../../src/shared/validation";
import { LEAVE_CATEGORIES } from "../../shared/settings";

const day = z.iso.date("Use a valid date.");
const half = z.enum(["FULL", "FIRST", "SECOND"]).default("FULL");
const id = z.union([z.uuid(), z.literal("")]).optional().transform((v) => v || undefined);

const request = {
  category: z.enum(LEAVE_CATEGORIES, "Select a leave type."),
  /** Which "Other" policy; the other types use the employee's assigned policy. */
  policyId: id,
  subType: optional(80),
  toilId: id,
  fromDate: day,
  toDate: day,
  fromHalf: half,
  toHalf: half,
  notes: optional(500),
};

function checkRange(v: { fromDate: string; toDate: string; fromHalf: string; toHalf: string }, ctx: z.RefinementCtx) {
  const issue = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
  if (v.toDate < v.fromDate) issue("toDate", "Cannot be before the from date.");
  else if (Date.parse(v.toDate) - Date.parse(v.fromDate) > 366 * 86_400_000) issue("toDate", "A request cannot be longer than a year.");
  else if (v.toDate !== v.fromDate) {
    if (v.fromHalf === "FIRST") issue("fromHalf", "A longer leave can only start with a full day or the second half.");
    if (v.toHalf === "SECOND") issue("toHalf", "A longer leave can only end with a full day or the first half.");
  }
}

export const leaveSchema = z.strictObject({ employeeId: z.uuid("Select an employee."), ...request }).superRefine(checkRange);
export const bulkLeaveSchema = z.strictObject({ employeeIds: z.array(z.uuid()).min(1, "Select at least one employee.").max(200), ...request }).superRefine(checkRange);
export type LeaveInput = z.output<typeof leaveSchema>;
export type BulkLeaveInput = z.output<typeof bulkLeaveSchema>;

export const adjustmentSchema = z.strictObject({
  category: z.enum(["ANNUAL", "CASUAL", "SICK"], "Select a leave type."),
  allowance: z.union([z.string(), z.number()]).transform(String)
    .pipe(z.string().trim().regex(/^-?\d{1,3}(\.\d{1,2})?$/, "Enter days such as 2 or -1.5."))
    .refine((v) => Number(v) !== 0, "Cannot be zero."),
  date: day,
  reason: optional(300),
});
export type AdjustmentInput = z.output<typeof adjustmentSchema>;

export const calculationSchema = z.strictObject({
  type: z.enum(["JOINING", "TERMINATION", "SWAP"], "Select a calculation."),
  category: z.enum(["ANNUAL", "CASUAL", "SICK"], "Select a leave type."),
  /** Joining date, end date or the date of the policy change. */
  date: day,
  oldPolicyId: id,
  reason: optional(300),
});
/** `adjustment` is the figure HR saw: nothing is posted if it has since changed. */
export const postCalculationSchema = calculationSchema.extend({ adjustment: z.string().regex(/^-?\d{1,3}(\.\d{1,2})?$/, "Calculate first.") });
