import { z } from "zod";
import { decimal, optional, required } from "../../../../src/shared/validation";
import { month } from "../leaves/leaves.validation";

export const createRunSchema = z.strictObject({ month, description: optional(300) });
export const addEmployeesSchema = z.strictObject({ employeeIds: z.array(z.uuid()).min(1, "Select at least one employee.").max(5000) });
export const addLineSchema = z.strictObject({ componentId: z.uuid("Select a component."), unit: decimal, rate: decimal });
export const updateLineSchema = z.strictObject({ unit: decimal, rate: decimal });
export const nameSchema = required(80);
