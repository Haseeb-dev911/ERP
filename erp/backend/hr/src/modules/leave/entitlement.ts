/**
 * How many days a policy gives someone in one leave period. Pure arithmetic.
 *
 * Joining, termination and swap were confirmed against FastHR's calculator
 * (docs/HR_REFERENCE_VERIFICATION.md). Progressive years and carry forward could not be observed
 * there; they follow the rules the owner of this system approved.
 */
import { Decimal } from "decimal.js";
import { addDays, addMonths, utcDate } from "../../shared/time";

export const ROUNDING = ["None", "Up", "Down", "Nearest Half", "Decimals"] as const;
export const BASES = ["None", "Monthly", "Daily"] as const;

export interface ServiceYear { allowance: string; carryForward?: string; negativeCarryForward?: string }

/** What a leave policy stores besides its columns. */
export interface PolicyRules {
  certificateAfterDays?: number;
  minServiceMonths?: number;
  prorated?: boolean;
  prorationBasis?: (typeof BASES)[number];
  prorationRounding?: (typeof ROUNDING)[number];
  prorationDecimals?: number;
  progressive?: boolean;
  years?: ServiceYear[];
  carryForward?: boolean;
  carryForwardLimit?: string;
  carryForwardNegative?: boolean;
  negativeCarryForwardLimit?: string;
  carryForwardExpiryMonths?: number;
  lifetimeLimit?: boolean;
  lifetimeCount?: number;
  lifetimeUnit?: "Requests" | "Days";
  repeatWaitBasis?: "From Date" | "To Date";
  repeatWaitMonths?: number;
  limitScope?: "Self" | "Group";
  limitGroup?: string;
}

export interface Period { start: string; end: string }

/** Days from `from` to `to`, both included; none when they are the wrong way round. */
export const daysBetween = (from: string, to: string) => (to < from ? 0 : Math.round((utcDate(to).getTime() - utcDate(from).getTime()) / 86_400_000) + 1);

/** Months of the period covered by the dates: whole ones count 1, a part month by its share of days. */
function monthsCovered(period: Period, from: string, to: string) {
  let months = new Decimal(0);
  for (let i = 0; i < 12; i++) {
    const first = addMonths(period.start, i);
    const last = addDays(addMonths(period.start, i + 1), -1);
    const covered = daysBetween(from > first ? from : first, to < last ? to : last);
    if (covered) months = months.plus(new Decimal(covered).div(daysBetween(first, last)));
  }
  return months;
}

/** "Nearest Half" rounds up to the next half day, as FastHR's calculator does. */
export function round(value: Decimal.Value, rounding: PolicyRules["prorationRounding"] = "Nearest Half", decimals = 2) {
  // Divisions leave a remainder far past what is stored, which must not push a whole number up.
  const exact = new Decimal(value).toDecimalPlaces(8);
  if (rounding === "Up") return exact.toDecimalPlaces(0, Decimal.ROUND_CEIL);
  if (rounding === "Down") return exact.toDecimalPlaces(0, Decimal.ROUND_FLOOR);
  if (rounding === "Nearest Half") return exact.times(2).toDecimalPlaces(0, Decimal.ROUND_CEIL).div(2);
  // Days are kept to two decimal places.
  return exact.toDecimalPlaces(rounding === "Decimals" ? Math.min(Math.max(decimals, 0), 2) : 2, Decimal.ROUND_HALF_UP);
}

/** The share of a year's allowance earned between two dates of the period. */
export function prorate(allowance: Decimal.Value, period: Period, from: string, to: string, rules: PolicyRules = {}) {
  const start = from > period.start ? from : period.start;
  const end = to < period.end ? to : period.end;
  if (end < start) return new Decimal(0);
  const share = rules.prorationBasis === "Daily"
    ? new Decimal(allowance).times(daysBetween(start, end)).div(daysBetween(period.start, period.end))
    : new Decimal(allowance).times(monthsCovered(period, start, end)).div(12);
  return round(share, rules.prorationRounding, rules.prorationDecimals);
}

/** A change of policy part way: each allowance for the days it applied, from the day employment began. */
export function swapEntitlement(oldAllowance: Decimal.Value, newAllowance: Decimal.Value, period: Period, from: string, swapDate: string, rules: PolicyRules = {}) {
  const start = from > period.start ? from : period.start;
  const change = swapDate < start ? start : swapDate;
  const total = new Decimal(oldAllowance).times(daysBetween(start, addDays(change, -1)))
    .plus(new Decimal(newAllowance).times(daysBetween(change, period.end)));
  return round(total.div(daysBetween(period.start, period.end)), rules.prorationRounding, rules.prorationDecimals);
}

/** Which year of service someone is in on a date: the first until a full year is completed. */
export function serviceYear(joiningDate: string | null, on: string) {
  let completed = 0;
  while (joiningDate && addMonths(joiningDate, (completed + 1) * 12) <= on) completed++;
  return completed + 1;
}

/** The allowance and carry forward caps that apply in a period. Empty caps mean no cap. */
export function terms(allowance: Decimal.Value, rules: PolicyRules, joiningDate: string | null, periodStart: string) {
  const rows = rules.progressive ? (rules.years ?? []) : [];
  // Service beyond the last row keeps the last row's figures.
  const row = rows.length ? rows[Math.min(serviceYear(joiningDate, periodStart), rows.length) - 1]! : undefined;
  return {
    allowance: new Decimal(row ? row.allowance : allowance),
    carryForwardLimit: row ? row.carryForward : rules.carryForwardLimit,
    negativeCarryForwardLimit: row ? row.negativeCarryForward : rules.negativeCarryForwardLimit,
  };
}

/** What the policy gives for a whole period, pro rata for someone who joined during it. */
export function entitlement(allowance: Decimal.Value, rules: PolicyRules, joiningDate: string | null, period: Period) {
  const full = terms(allowance, rules, joiningDate, period.start).allowance;
  const prorated = !!rules.prorated && rules.prorationBasis !== "None" && !!joiningDate && joiningDate > period.start;
  return { full, earned: prorated ? prorate(full, period, joiningDate!, period.end, rules) : full };
}

const capped = (value: Decimal, limit: string | undefined) => (limit === undefined || limit === "" ? value : Decimal.min(value, limit));

/** What moves into the next period from a closing balance: unused days up, or a shortfall down. */
export function carryOver(closing: Decimal, rules: PolicyRules, limits: ReturnType<typeof terms>) {
  if (closing.gt(0) && rules.carryForward) return capped(closing, limits.carryForwardLimit);
  if (closing.lt(0) && rules.carryForwardNegative) return capped(closing.negated(), limits.negativeCarryForwardLimit).negated();
  return new Decimal(0);
}

export interface Entry { kind: string; allowance: Decimal.Value; expiresOn: string | null }
/** A live request: pending or approved. */
export interface Used { from: string; units: Decimal.Value; status: string }

/**
 * Available = Allowance + Adjustments - Approved - Pending, where the allowance is pro rata for
 * a joiner and the adjustments include what was carried in, less whatever of it has lapsed.
 * Carried days are used first: only those not taken by their expiry date lapse.
 * `request` is one being considered and not yet saved.
 */
export function balanceOf(
  policy: { allowance: Decimal.Value; rules: PolicyRules }, joiningDate: string | null, period: Period,
  entries: Entry[], used: Used[], asOf: string, request?: { from: string; units: number },
) {
  const { full, earned } = entitlement(policy.allowance, policy.rules, joiningDate, period);
  const sum = (values: Decimal.Value[]) => values.reduce<Decimal>((total, v) => total.plus(v), new Decimal(0));
  const carry = entries.find((e) => e.kind === "CARRY_FORWARD");
  const carried = new Decimal(carry?.allowance ?? 0);
  const adjustment = sum(entries.filter((e) => e.kind !== "CARRY_FORWARD").map((e) => e.allowance));
  const approved = sum(used.filter((u) => u.status === "APPROVED").map((u) => u.units));
  const pending = sum(used.filter((u) => u.status === "PENDING").map((u) => u.units));
  const expiresOn = carry?.expiresOn ?? null;
  let expired = new Decimal(0);
  if (expiresOn && carried.gt(0) && asOf > expiresOn) {
    const inTime = sum([...used, ...(request ? [request] : [])].filter((u) => u.from <= expiresOn).map((u) => u.units));
    expired = Decimal.max(0, carried.minus(inTime));
  }
  const available = earned.plus(adjustment).plus(carried).minus(expired).minus(approved).minus(pending);
  return { full, prorata: earned.minus(full), adjustment, carried, expired, expiresOn, approved, pending, available };
}

export interface Taken { from: string; to: string; units: Decimal.Value }

/**
 * Why a new request breaks a lifetime limit or its repeat wait, given the earlier live requests
 * of the policy (or of its limit group).
 */
export function lifetimeProblem(rules: PolicyRules, earlier: Taken[], request: { from: string; units: number }) {
  if (rules.lifetimeLimit && rules.lifetimeCount) {
    const days = rules.lifetimeUnit === "Days";
    const used = days ? earlier.reduce((sum, t) => sum.plus(t.units), new Decimal(0)) : new Decimal(earlier.length);
    if (used.plus(days ? request.units : 1).gt(rules.lifetimeCount)) {
      return days
        ? `This leave is limited to ${rules.lifetimeCount} day(s) in all; ${used.toString()} already taken or requested.`
        : `This leave is limited to ${rules.lifetimeCount} request(s) in all, and that many have been made.`;
    }
  }
  if (rules.repeatWaitMonths) {
    for (const taken of earlier) {
      const next = addMonths(rules.repeatWaitBasis === "To Date" ? taken.to : taken.from, rules.repeatWaitMonths);
      // Only a later request waits: one booked before the earlier one is measured from itself.
      if (request.from >= taken.from && request.from < next) return `This leave can be taken again from ${next}.`;
      if (request.from < taken.from && addMonths(request.from, rules.repeatWaitMonths) > taken.from) {
        return `This leave is already booked from ${taken.from}, too soon after these dates.`;
      }
    }
  }
  return undefined;
}
