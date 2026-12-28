import { z } from "zod";
import { date, decimal } from "../../../../src/shared/validation";
import { uploadSchema } from "../../shared/sheet";
import { month } from "../leaves/leaves.validation";

export const bulkSchema = z
  .strictObject({
    action: z.enum(["add", "update", "delete"]),
    componentId: z.uuid("Select a component."),
    employeeIds: z.array(z.uuid()).min(1, "Select at least one employee.").max(5000),
    unit: z.union([decimal, z.literal("")]).optional(),
    rate: z.union([decimal, z.literal("")]).optional(),
    /** Figures for particular employees, in place of the shared unit and rate. */
    values: z.record(z.uuid(), z.strictObject({ unit: decimal, rate: decimal })).optional(),
  })
  .refine((v) => v.action === "delete" || v.employeeIds.every((id) => v.values?.[id] || (v.unit && v.rate)), { path: ["rate"], message: "Enter the unit and rate." });
export type Bulk = z.output<typeof bulkSchema>;

export const importSchema = uploadSchema;
export const leaveImportSchema = uploadSchema.extend({ month, recordDate: date });
export const templateQuery = z.object({
  componentIds: z.string().transform((v) => v.split(",")).pipe(z.array(z.uuid()).min(1).max(30)),
  departmentId: z.uuid().optional(),
  designationId: z.uuid().optional(),
});
export const holdersQuery = z.object({ componentId: z.uuid() });
export const filterQuery = z.object({ departmentId: z.uuid().optional(), designationId: z.uuid().optional() });
