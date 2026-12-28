import Decimal from "decimal.js";

/** Pure payroll calculation: no database, no clock. Money is rounded half-up to 2 places per line. */
export const money = (v: Decimal.Value) => new Decimal(v).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
const sum = (values: Decimal[]) => values.reduce((a, b) => a.plus(b), new Decimal(0));

export interface InputLine {
  kind: "EARNING" | "DEDUCTION";
  amount: Decimal.Value;
  incomeTax: boolean;
  socialSecurity: boolean;
  eobi: boolean;
  preTax: boolean;
  basic: boolean;
  medical?: boolean;
}

export interface Slab { fromAmount: Decimal.Value; toAmount: Decimal.Value | null; fixedTax: Decimal.Value; ratePercent: Decimal.Value }
interface Flags { incomeTax: boolean; socialSecurity: boolean; eobi: boolean }

export interface EngineInput {
  lines: InputLine[];
  employee: Flags & { providentFund: boolean; taxMonthlyOnly: boolean; lateRate: Decimal.Value };
  attendance: { unpaidDays: Decimal.Value; lateAllowed: number; lateActual: number; daysInMonth?: number };
  settings: {
    unpaidDayDivisor: number; eobiWageBase: Decimal.Value; eobiEmployeeRate: Decimal.Value; eobiEmployerRate: Decimal.Value;
    pfEmployeeRate: Decimal.Value; pfEmployerRate: Decimal.Value;
  };
  /** Which bases the unpaid-leave and late deductions reduce (flags on S008 and S009). */
  reductions: { unpaid: Flags; late: Flags };
  scheme: null | {
    type: "FLAT_RATE" | "FIXED"; employeeRate: Decimal.Value; employerRate: Decimal.Value; wageCeiling: Decimal.Value;
    employeeAmount: Decimal.Value; employerAmount: Decimal.Value;
  };
  tax: { slabs: Slab[]; monthsRemaining: number; priorTaxable: Decimal.Value; priorTax: Decimal.Value };
  loans: { id: string; monthly: Decimal.Value; outstanding: Decimal.Value }[];
  advances: { id: string; amount: Decimal.Value }[];
}

export interface SystemLine { code: string; kind: "DEDUCTION" | "EMPLOYER"; amount: Decimal; sourceId?: string; unit?: number; rate?: Decimal }

export function annualTax(income: Decimal, slabs: Slab[]) {
  const slab = slabs.find((s) => income.gt(s.fromAmount) && (s.toAmount === null || income.lte(s.toAmount)));
  return slab ? money(new Decimal(slab.fixedTax).plus(income.minus(slab.fromAmount).times(slab.ratePercent).div(100))) : new Decimal(0);
}

export function calculate(input: EngineInput) {
  const { lines, employee, attendance, settings, reductions, scheme, tax } = input;
  const out: SystemLine[] = [];
  const warnings: string[] = [];
  /** Problems that leave a deduction uncalculated, so the payroll cannot be approved. */
  const incomplete: string[] = [];
  const missing = (message: string) => {
    warnings.push(message);
    incomplete.push(message);
  };
  const add = (code: string, amount: Decimal, kind: SystemLine["kind"] = "DEDUCTION", sourceId?: string) => {
    if (amount.gt(0)) out.push({ code, kind, amount: money(amount), sourceId });
  };

  const earningLines = lines.filter((l) => l.kind === "EARNING");
  const earnings = sum(earningLines.map((l) => money(l.amount)));
  const fixedDeductions = lines.filter((l) => l.kind === "DEDUCTION");
  const basic = sum(earningLines.filter((l) => l.basic).map((l) => money(l.amount)));

  // Day rate is monthly gross earnings over the divisor; 0 means the calendar days of the month.
  const divisor = settings.unpaidDayDivisor || attendance.daysInMonth || 30;
  const unpaid = Decimal.min(money(earnings.div(divisor).times(attendance.unpaidDays)), earnings);
  // Every late arrival beyond the allowance costs the employee's rate.
  const extraLates = Math.max(0, attendance.lateActual - attendance.lateAllowed);
  const late = money(new Decimal(extraLates).times(employee.lateRate));
  // Payment of Wages Act 1936, s.8 limits fines to 3% of the wages of the period. Warn, do not alter.
  if (late.gt(money(earnings.times("0.03")))) warnings.push("Late deduction is more than 3% of earnings; check it against the Payment of Wages Act.");
  add("S008", unpaid);
  if (late.gt(0)) out.push({ code: "S009", kind: "DEDUCTION", amount: late, unit: extraLates, rate: new Decimal(employee.lateRate) });

  const base = (flag: keyof Flags) =>
    Decimal.max(0, sum(earningLines.filter((l) => l[flag]).map((l) => money(l.amount)))
      .minus(reductions.unpaid[flag] ? unpaid : 0)
      .minus(reductions.late[flag] ? late : 0));

  if (employee.eobi) {
    const wage = new Decimal(settings.eobiWageBase);
    if (wage.isZero()) missing("EOBI wage base is not set.");
    add("S003", wage.times(settings.eobiEmployeeRate).div(100));
    add("S003", wage.times(settings.eobiEmployerRate).div(100), "EMPLOYER");
  }

  if (employee.socialSecurity) {
    if (!scheme) missing("No active social security scheme for the employee's province.");
    else if (scheme.type === "FIXED") {
      add("S002", new Decimal(scheme.employeeAmount));
      add("S002", new Decimal(scheme.employerAmount), "EMPLOYER");
    } else {
      let wages = base("socialSecurity");
      if (new Decimal(scheme.wageCeiling).gt(0)) wages = Decimal.min(wages, scheme.wageCeiling);
      add("S002", wages.times(scheme.employeeRate).div(100));
      add("S002", wages.times(scheme.employerRate).div(100), "EMPLOYER");
    }
  }

  if (employee.providentFund) {
    add("S004", basic.times(settings.pfEmployeeRate).div(100));
    add("S004", basic.times(settings.pfEmployerRate).div(100), "EMPLOYER");
  }

  // Pre-tax deductions reduce taxable income before tax.
  const preTax = sum(fixedDeductions.filter((l) => l.preTax).map((l) => money(l.amount)));
  // Medical allowance is exempt from tax up to 10% of basic salary.
  const medical = sum(earningLines.filter((l) => l.medical && l.incomeTax).map((l) => money(l.amount)));
  const exempt = money(Decimal.min(medical, basic.times("0.1")));
  const taxable = Decimal.max(0, base("incomeTax").minus(preTax).minus(exempt));
  let incomeTax = new Decimal(0);
  if (employee.incomeTax) {
    if (!tax.slabs.length) missing("No income tax slabs are defined for this tax year.");
    else if (employee.taxMonthlyOnly) incomeTax = money(annualTax(taxable.times(12), tax.slabs).div(12));
    else {
      // Projection: what was already taxed plus this month repeated for the rest of the tax year.
      const projected = taxable.times(tax.monthsRemaining).plus(tax.priorTaxable);
      const left = annualTax(projected, tax.slabs).minus(tax.priorTax);
      incomeTax = Decimal.max(0, money(left.div(tax.monthsRemaining)));
    }
    add("S001", incomeTax);
  }

  for (const loan of input.loans) add("S006", Decimal.min(loan.monthly, loan.outstanding), "DEDUCTION", loan.id);
  for (const advance of input.advances) add("S005", new Decimal(advance.amount), "DEDUCTION", advance.id);

  const deductions = sum(fixedDeductions.map((l) => money(l.amount))).plus(sum(out.filter((l) => l.kind === "DEDUCTION").map((l) => l.amount)));
  const employerCost = sum(out.filter((l) => l.kind === "EMPLOYER").map((l) => l.amount));
  const net = earnings.minus(deductions);
  if (net.lt(0)) warnings.push("Net salary is negative.");

  return { lines: out, earnings, deductions, employerCost, net, taxable, incomeTax, warnings, incomplete };
}

/** Pakistani tax year starts in July; 2026 means July 2026 to June 2027. */
export const taxYearOf = (month: Date) => (month.getUTCMonth() >= 6 ? month.getUTCFullYear() : month.getUTCFullYear() - 1);
export const monthsRemaining = (month: Date) => ((17 - month.getUTCMonth()) % 12) + 1;

const DAY = 24 * 60 * 60 * 1000;
/** Calendar days of the period the employee was on the payroll, for mid-month joiners and leavers. */
export function daysEmployed(periodFrom: Date, periodTo: Date, start: Date, leaving: Date | null) {
  const from = Math.max(periodFrom.getTime(), start.getTime());
  const to = Math.min(periodTo.getTime(), leaving?.getTime() ?? periodTo.getTime());
  return { days: Math.max(0, Math.round((to - from) / DAY) + 1), total: Math.round((periodTo.getTime() - periodFrom.getTime()) / DAY) + 1 };
}
