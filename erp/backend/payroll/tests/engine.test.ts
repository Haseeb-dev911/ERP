import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import { annualTax, calculate, daysEmployed, monthsRemaining, taxYearOf, type EngineInput } from "../src/modules/runs/engine";
import { TAX_SLABS } from "../src/pakistan";

const slabs = [
  { fromAmount: "0", toAmount: "600000", fixedTax: "0", ratePercent: "0" },
  { fromAmount: "600000", toAmount: "1200000", fixedTax: "0", ratePercent: "5" },
  { fromAmount: "1200000", toAmount: null, fixedTax: "30000", ratePercent: "10" },
];
const none = { incomeTax: false, socialSecurity: false, eobi: false };
const all = { incomeTax: true, socialSecurity: true, eobi: true };

const input = (over: Partial<EngineInput> = {}): EngineInput => ({
  lines: [{ kind: "EARNING", amount: "90000", ...all, preTax: false, basic: true }],
  employee: { ...none, providentFund: false, taxMonthlyOnly: false, lateRate: "500" },
  attendance: { unpaidDays: 0, lateAllowed: 3, lateActual: 0 },
  settings: { unpaidDayDivisor: 30, eobiWageBase: "40000", eobiEmployeeRate: "1", eobiEmployerRate: "5", pfEmployeeRate: "8", pfEmployerRate: "8" },
  reductions: { unpaid: all, late: all },
  scheme: null,
  tax: { slabs, monthsRemaining: 12, priorTaxable: 0, priorTax: 0 },
  loans: [],
  advances: [],
  ...over,
});
const amount = (r: ReturnType<typeof calculate>, code: string, kind = "DEDUCTION") =>
  r.lines.find((l) => l.code === code && l.kind === kind)?.amount.toFixed(2);

describe("calculation engine", () => {
  it("handles unpaid days and late arrivals above the allowance", () => {
    const r = calculate(input({ attendance: { unpaidDays: 2, lateAllowed: 3, lateActual: 5 } }));
    expect(amount(r, "S008")).toBe("6000.00");
    expect(amount(r, "S009")).toBe("1000.00");
    expect(r.net.toFixed(2)).toBe("83000.00");
  });

  it("annualises income tax over the remaining months", () => {
    const r = calculate(input({ employee: { ...input().employee, incomeTax: true } }));
    // 90,000 x 12 = 1,080,000 -> 5% of 480,000 = 24,000 a year
    expect(amount(r, "S001")).toBe("2000.00");
  });

  it("keeps employer contributions out of net pay", () => {
    const r = calculate(input({ employee: { ...input().employee, eobi: true, providentFund: true } }));
    expect(amount(r, "S003")).toBe("400.00");
    expect(amount(r, "S003", "EMPLOYER")).toBe("2000.00");
    expect(r.net.toFixed(2)).toBe("82400.00"); // 90000 - 400 EOBI - 7200 PF
    expect(r.employerCost.toFixed(2)).toBe("9200.00");
  });

  it("applies pre-tax deductions before tax", () => {
    const base = input();
    const r = calculate(input({
      employee: { ...base.employee, incomeTax: true },
      lines: [...base.lines, { kind: "DEDUCTION", amount: "10000", ...none, preTax: true, basic: false }],
    }));
    expect(r.taxable.toFixed(2)).toBe("80000.00");
    expect(amount(r, "S001")).toBe("1500.00");
  });

  it("limits a loan to its balance and warns on negative net pay", () => {
    const r = calculate(input({ loans: [{ id: "l", monthly: "5000", outstanding: "800" }], advances: [{ id: "a", amount: "100000" }] }));
    expect(amount(r, "S006")).toBe("800.00");
    expect(r.warnings).toContain("Net salary is negative.");
  });

  it("warns instead of guessing when rates are missing", () => {
    const r = calculate(input({ employee: { ...input().employee, incomeTax: true, socialSecurity: true }, tax: { slabs: [], monthsRemaining: 12, priorTaxable: 0, priorTax: 0 } }));
    expect(r.warnings).toHaveLength(2);
    expect(r.lines).toHaveLength(0);
  });

  it("uses a July to June tax year", () => {
    expect(taxYearOf(new Date("2026-06-01"))).toBe(2025);
    expect(monthsRemaining(new Date("2026-07-01"))).toBe(12);
    expect(monthsRemaining(new Date("2027-06-01"))).toBe(1);
    expect(annualTax(new Decimal(1_300_000), slabs).toFixed(2)).toBe("40000.00");
  });
});

describe("Pakistan rules", () => {
  it("matches the salaried slab table at every boundary", () => {
    for (const [year, rows] of Object.entries(TAX_SLABS)) {
      // Each slab's fixed tax must equal the tax at the top of the one below it.
      rows.slice(1).forEach((row) => expect(annualTax(new Decimal(row.fromAmount), rows).toNumber(), `${year} ${row.fromAmount}`).toBe(row.fixedTax));
    }
    expect(annualTax(new Decimal(8_000_000), TAX_SLABS[2026]).toFixed(2)).toBe("1774000.00");
  });

  it("deducts the full rate for every extra late, warning above 3% of earnings", () => {
    const r = calculate(input({ attendance: { unpaidDays: 0, lateAllowed: 0, lateActual: 20 } }));
    expect(amount(r, "S009")).toBe("10000.00");
    expect(r.warnings.join(" ")).toContain("more than 3% of earnings");
  });

  it("exempts medical allowance up to 10% of basic", () => {
    const base = input();
    const r = calculate(input({ lines: [...base.lines, { kind: "EARNING", amount: "15000", ...all, preTax: false, basic: false, medical: true }] }));
    expect(r.taxable.toFixed(2)).toBe("96000.00"); // 105,000 less 9,000
  });

  it("prices an unpaid day on calendar days when the divisor is 0", () => {
    const base = input();
    const r = calculate(input({ settings: { ...base.settings, unpaidDayDivisor: 0 }, attendance: { unpaidDays: 1, lateAllowed: 0, lateActual: 0, daysInMonth: 31 } }));
    expect(amount(r, "S008")).toBe("2903.23");
  });

  it("counts days for mid-month joiners and leavers", () => {
    const d = (v: string) => new Date(v);
    expect(daysEmployed(d("2026-07-01"), d("2026-07-31"), d("2026-07-17"), null)).toEqual({ days: 15, total: 31 });
    expect(daysEmployed(d("2026-07-01"), d("2026-07-31"), d("2025-01-01"), d("2026-07-10"))).toEqual({ days: 10, total: 31 });
  });
});
