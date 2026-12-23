import { z } from "zod";
import { required } from "../../../../src/shared/validation";

export const createSchema = z.strictObject({ name: required(80) });
export const updateSchema = z.strictObject({ name: required(80).optional(), active: z.boolean().optional() });
