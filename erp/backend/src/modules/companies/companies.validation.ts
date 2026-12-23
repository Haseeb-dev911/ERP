import { z } from "zod";

export const createCompanySchema = z.strictObject({
  name: z.string().trim().min(2, "Enter the company name.").max(100),
});
