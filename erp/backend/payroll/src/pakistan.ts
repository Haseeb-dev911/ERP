import type { Tx } from "../../src/database/prisma";

/**
 * Starting figures for Pakistan. Sources and what still needs confirming are listed in
 * docs/CALCULATION_RULES.md. A company can change every one of them.
 */
const slab = (fromAmount: number, toAmount: number | null, fixedTax: number, ratePercent: number) => ({ fromAmount, toAmount, fixedTax, ratePercent });

/** Salaried individuals; the key is the year the tax year starts (July). */
export const TAX_SLABS = {
  2025: [slab(0, 600000, 0, 0), slab(600000, 1200000, 0, 1), slab(1200000, 2200000, 6000, 11), slab(2200000, 3200000, 116000, 23),
    slab(3200000, 4100000, 346000, 30), slab(4100000, null, 616000, 35)],
  2026: [slab(0, 600000, 0, 0), slab(600000, 1200000, 0, 1), slab(1200000, 2200000, 6000, 11), slab(2200000, 3200000, 116000, 20),
    slab(3200000, 4100000, 316000, 25), slab(4100000, 5600000, 541000, 29), slab(5600000, 7000000, 976000, 32), slab(7000000, null, 1424000, 35)],
};

export const STATUTORY = { eobiWageBase: 40700, eobiEmployeeRate: 1, eobiEmployerRate: 5, unpaidDayDivisor: 0 };

/** Provincial social security: employer only, on wages up to the ceiling. */
export const SOCIAL_SECURITY = [
  { province: "PUNJAB", employerRate: 6, wageCeiling: 40000 },
  { province: "SINDH", employerRate: 6, wageCeiling: 43000 },
  { province: "KHYBER PAKHTUNKHWA", employerRate: 6, wageCeiling: 40000 },
];

export const MINIMUM_WAGE: Record<string, number> = {
  PUNJAB: 40000, SINDH: 43000, "KHYBER PAKHTUNKHWA": 40000, "CAPITAL TERRITORY": 40700,
};

/** Writes the figures into a company, replacing those tax years and provinces. */
export async function applyPakistanDefaults(tx: Tx, companyId: string) {
  for (const [year, slabs] of Object.entries(TAX_SLABS)) {
    await tx.taxSlab.deleteMany({ where: { companyId, taxYear: Number(year) } });
    await tx.taxSlab.createMany({ data: slabs.map((s) => ({ ...s, companyId, taxYear: Number(year) })) });
  }
  await tx.statutorySetting.upsert({ where: { companyId }, create: { ...STATUTORY, companyId }, update: STATUTORY });
  for (const s of SOCIAL_SECURITY) {
    const data = { ...s, active: true, type: "FLAT_RATE" as const, employeeRate: 0 };
    await tx.socialSecurityScheme.upsert({
      where: { companyId_province: { companyId, province: s.province } }, create: { ...data, companyId }, update: data,
    });
  }
}
