import { z } from "zod";
import { required, text } from "../../../../src/shared/validation";

const field = (max = 120) => text(max).default("");

export const businessSchema = z.strictObject({
  businessName: required(120),
  phone: field(30), mobile: field(30), email: field(120), website: field(120), branch: field(80),
  address1: field(), address2: field(), address3: field(), address4: field(), address5: field(),
  cnic: field(20), stn: field(30), ntn: field(30),
  dateFormat: z.enum(["DD/MM/YYYY", "YYYY-MM-DD", "DD MMM YYYY"]).default("DD/MM/YYYY"),
  timeZone: field(60).default("Asia/Karachi"),
});
export type Business = z.output<typeof businessSchema>;
export const logoSchema = z.strictObject({ image: z.string().max(1_500_000, "The image must be at most 1 MB.") });
