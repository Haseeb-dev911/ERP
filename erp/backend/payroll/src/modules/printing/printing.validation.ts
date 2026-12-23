import { z } from "zod";
import { required, text } from "../../../../src/shared/validation";

export const HEADER_KEYS = ["logo", "businessName", "branch", "address", "phone", "mobile", "email", "website", "ntn", "stn"] as const;
export const DOCUMENT_KEYS = ["code", "name", "department", "designation", "month", "year", "period", "periodFrom", "periodTo", "cnic", "joiningDate", "paymentMethod"] as const;

const margin = z.coerce.number().min(5).max(50);
const colour = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a colour like #1a2b3c.");

export const settingsSchema = z.strictObject({
  title: required(60),
  pageSize: z.enum(["A4", "A5", "LETTER", "LEGAL"]),
  orientation: z.enum(["portrait", "landscape"]),
  margins: z.strictObject({ top: margin, right: margin, bottom: margin, left: margin }),
  fontSize: z.coerce.number().min(7).max(16),
  textColor: colour,
  headerColor: colour,
  pageNumbers: z.boolean(),
  headerEveryPage: z.boolean(),
  footerLastPage: z.boolean(),
  footerEveryPage: z.boolean(),
  headerFields: z.array(z.strictObject({ key: z.enum(HEADER_KEYS), show: z.boolean(), zone: z.enum(["left", "center", "right"]) })).max(HEADER_KEYS.length),
  businessFooter: text(500),
  documentFields: z.array(z.strictObject({ key: z.enum(DOCUMENT_KEYS), show: z.boolean() })).max(DOCUMENT_KEYS.length),
  showNet: z.boolean(),
  showEmployer: z.boolean(),
  footerNote: text(500),
  signatures: z.array(z.strictObject({ show: z.boolean(), name: text(60), label: text(60), signatureId: z.uuid().nullable() })).max(4),
});
export type Settings = z.output<typeof settingsSchema>;

export const DEFAULT_SETTINGS: Settings = {
  title: "Payslip", pageSize: "A4", orientation: "portrait", margins: { top: 15, right: 15, bottom: 15, left: 15 },
  fontSize: 10, textColor: "#161a21", headerColor: "#e8eefb", pageNumbers: true, headerEveryPage: true, footerLastPage: true, footerEveryPage: false,
  headerFields: HEADER_KEYS.map((key) => ({ key, show: ["logo", "businessName", "address", "phone", "ntn"].includes(key), zone: key === "logo" ? "left" : "right" })),
  businessFooter: "",
  documentFields: DOCUMENT_KEYS.map((key) => ({ key, show: !["year", "periodFrom", "periodTo"].includes(key) })),
  showNet: true, showEmployer: false, footerNote: "This is a computer generated payslip.",
  signatures: ["Prepared by", "Approved by", "", "Received by"].map((label) => ({ show: label !== "", name: "", label, signatureId: null })),
};

export const templateSchema = z.strictObject({ name: required(60), settings: settingsSchema.optional(), active: z.boolean().optional(), isDefault: z.boolean().optional() });
export const templateUpdateSchema = templateSchema.partial();
export const signatureSchema = z.strictObject({ name: required(60), image: z.string().max(2_900_000, "The image must be at most 2 MB."), active: z.boolean().default(true) });
export const signatureUpdateSchema = z.strictObject({ name: required(60).optional(), active: z.boolean().optional() });
