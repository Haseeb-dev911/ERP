import { today, trim } from "@/lib/format";
import { problem, type Rules } from "@/lib/validation";

export const STATUTORY = [
  ["eobiWageBase", "EOBI wage base (monthly)"], ["eobiEmployeeRate", "EOBI employee %"], ["eobiEmployerRate", "EOBI employer %"],
  ["pfEmployeeRate", "Provident fund employee % of basic"], ["pfEmployerRate", "Provident fund employer % of basic"],
  ["unpaidDayDivisor", "Days used to price one unpaid day (0 = days in the month)"],
] as const;
export const SLAB = [["fromAmount", "Annual income from"], ["toAmount", "To (blank = no limit)"], ["fixedTax", "Fixed tax"], ["ratePercent", "% above 'from'"]] as const;
export type Row = Record<string, string>;
export const clean = (row: Row, keys: readonly (readonly [string, string])[]) => Object.fromEntries(keys.map(([k]) => [k, trim(row[k])]));
// The tax year runs July to June and is named after the year it starts.
export const currentTaxYear = () => Number(today().slice(0, 4)) - (Number(today().slice(5, 7)) >= 7 ? 0 : 1);

export const amountRule = (rules: Rules) => ({ validate: (v: unknown) => problem(rules, v) ?? true });
