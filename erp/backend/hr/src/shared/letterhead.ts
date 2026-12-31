import type { Tx } from "../../../src/database/prisma";

/** What a printed page may show about the business, from the company's business information. */
export const BUSINESS_FIELDS = {
  logo: "Logo", businessName: "Business name", branch: "Branch", address: "Address", phone: "Phone", mobile: "Mobile",
  email: "Email", website: "Website", ntn: "NTN", cnic: "CNIC", stn: "STN",
} as const;
export type BusinessField = keyof typeof BUSINESS_FIELDS;
export const BUSINESS_KEYS = Object.keys(BUSINESS_FIELDS) as [BusinessField, ...BusinessField[]];

const PREFIXED: Partial<Record<BusinessField, string>> = { phone: "Phone", mobile: "Mobile", ntn: "NTN", cnic: "CNIC", stn: "STN" };

/** The printed text of each field the company has filled in, and its logo. */
export async function businessDetails(tx: Tx, companyId: string) {
  const company = await tx.company.findUniqueOrThrow({ where: { id: companyId }, select: { name: true, business: true } });
  const business = (company.business ?? {}) as Record<string, string | undefined>;
  const address = [business.address1, business.address2, business.address3, business.address4, business.address5].filter(Boolean).join(", ");
  const values: Partial<Record<BusinessField, string>> = { businessName: business.businessName || company.name, address };
  for (const key of ["branch", "phone", "mobile", "email", "website", "ntn", "cnic", "stn"] as const) {
    const value = business[key];
    if (value) values[key] = PREFIXED[key] ? `${PREFIXED[key]}: ${value}` : value;
  }
  const logo = (await tx.logo.findUnique({ where: { companyId } }))?.image;
  return { values, logo };
}
