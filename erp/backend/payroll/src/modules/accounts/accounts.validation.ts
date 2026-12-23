import { z } from "zod";
import { required } from "../../../../src/shared/validation";

const number = z.string().trim().regex(/^\d{3,10}$/, "Use 3 to 10 digits.");
export const createSchema = z.strictObject({ number, name: required(100), isBank: z.boolean().default(false) });
export const updateSchema = z.strictObject({ name: required(100).optional(), isBank: z.boolean().optional(), active: z.boolean().optional() });
