import { Decimal } from "decimal.js";
import { eachDay } from "../../shared/time";

/** FULL, or which half of the day is off. */
export type Half = "FULL" | "FIRST" | "SECOND";
export interface Span { from: string; to: string; fromHalf: Half; toHalf: Half }

/**
 * Days a request consumes: 1 per counted day, 0.5 for a half day at either end.
 * A single-day request takes its half from `fromHalf`.
 */
export function countUnits({ from, to, fromHalf, toHalf }: Span, isCounted: (day: string) => boolean) {
  return eachDay(from, to).reduce((units, day) => {
    if (!isCounted(day)) return units;
    const half = day === from ? fromHalf : day === to ? toHalf : "FULL";
    return units + (half === "FULL" ? 1 : 0.5);
  }, 0);
}

/** The halves of one day a request occupies. */
function halves(span: Span, day: string): string[] {
  if (day < span.from || day > span.to) return [];
  const half = day === span.from ? span.fromHalf : day === span.to ? span.toHalf : "FULL";
  return half === "FULL" ? ["FIRST", "SECOND"] : [half];
}

/** Two requests clash when they claim the same half of the same day. */
export function overlaps(a: Span, b: Span) {
  const from = a.from > b.from ? a.from : b.from;
  const to = a.to < b.to ? a.to : b.to;
  if (from > to) return false;
  return eachDay(from, to).some((day) => {
    const other = halves(b, day);
    return halves(a, day).some((h) => other.includes(h));
  });
}

/** Available = Allowance + Adjustment - Approved - Pending (observed in FastHR). */
export function available(allowance: Decimal.Value, adjustment: Decimal.Value, approved: Decimal.Value, pending: Decimal.Value) {
  return new Decimal(allowance).plus(adjustment).minus(approved).minus(pending);
}
