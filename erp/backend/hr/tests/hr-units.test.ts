import { Decimal } from "decimal.js";
import { describe, expect, it } from "vitest";
import { lateBy, workedMinutes } from "../src/modules/attendance/attendance.calc";
import { available, countUnits, overlaps, type Span } from "../src/modules/leave/leave.calc";
import { resolveRange } from "../src/modules/reports/reports.range";
import { addMonths, localParts, weekStart, zonedToUtc } from "../src/shared/time";

const span = (from: string, to: string, fromHalf: Span["fromHalf"] = "FULL", toHalf: Span["toHalf"] = "FULL") => ({ from, to, fromHalf, toHalf });
const weekdays = (day: string) => ![0, 6].includes(new Date(`${day}T00:00:00Z`).getUTCDay());

describe("leave arithmetic", () => {
  it("counts only counted days, with half days at the ends", () => {
    expect(countUnits(span("2026-03-02", "2026-03-06"), weekdays)).toBe(5);
    expect(countUnits(span("2026-03-06", "2026-03-09"), weekdays)).toBe(2); // Friday and Monday
    expect(countUnits(span("2026-03-06", "2026-03-09"), () => true)).toBe(4);
    expect(countUnits(span("2026-03-02", "2026-03-02", "FIRST"), weekdays)).toBe(0.5);
    expect(countUnits(span("2026-03-02", "2026-03-04", "SECOND", "FIRST"), weekdays)).toBe(2);
    expect(countUnits(span("2026-03-07", "2026-03-08"), weekdays)).toBe(0);
  });

  it("lets two halves of one day be booked separately", () => {
    const morning = span("2026-03-02", "2026-03-02", "FIRST");
    expect(overlaps(morning, span("2026-03-02", "2026-03-02", "SECOND"))).toBe(false);
    expect(overlaps(morning, span("2026-03-02", "2026-03-02", "FIRST"))).toBe(true);
    expect(overlaps(morning, span("2026-03-01", "2026-03-03"))).toBe(true);
    expect(overlaps(span("2026-03-02", "2026-03-03"), span("2026-03-04", "2026-03-05"))).toBe(false);
  });

  it("Available = Allowance + Adjustment - Approved - Pending, without floating point error", () => {
    expect(available("14", "1.5", "3", "2.5").toString()).toBe("10");
    expect(available("0.3", "0", "0.1", "0.2").equals(new Decimal(0))).toBe(true);
  });
});

describe("attendance arithmetic", () => {
  it("marks a delay as late only beyond the allowed minutes, and then counts all of it", () => {
    expect(lateBy(9 * 60, "09:00", 0)).toBe(0);
    expect(lateBy(9 * 60 + 1, "09:00", 0)).toBe(1);
    expect(lateBy(9 * 60 + 15, "09:00", 15)).toBe(0);
    expect(lateBy(9 * 60 + 16, "09:00", 15)).toBe(16);
    expect(lateBy(8 * 60, "09:00", 0)).toBe(0);
  });

  it("measures a shift from instants, across midnight too", () => {
    expect(workedMinutes(new Date("2026-03-02T20:00:00Z"), new Date("2026-03-03T04:30:00Z"))).toBe(510);
    expect(workedMinutes(new Date(), null)).toBeNull();
  });
});

describe("dates and time zones", () => {
  it("converts a company's clock time to the right instant, with and without summer time", () => {
    expect(zonedToUtc("2026-07-01", "09:00", "Asia/Karachi").toISOString()).toBe("2026-07-01T04:00:00.000Z");
    expect(zonedToUtc("2026-07-01", "09:00", "Europe/London").toISOString()).toBe("2026-07-01T08:00:00.000Z");
    expect(zonedToUtc("2026-01-15", "09:00", "Europe/London").toISOString()).toBe("2026-01-15T09:00:00.000Z");
  });

  it("puts an instant on the company's day, not the server's", () => {
    expect(localParts(new Date("2026-03-01T20:00:00Z"), "Asia/Karachi")).toMatchObject({ date: "2026-03-02", time: "01:00" });
    expect(localParts(new Date("2026-03-01T20:00:00Z"), "Europe/London")).toMatchObject({ date: "2026-03-01", time: "20:00" });
  });

  it("handles month ends and weeks", () => {
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2028-01-31", 1)).toBe("2028-02-29");
    expect(weekStart("2026-03-08")).toBe("2026-03-02"); // a Sunday belongs to the week before it
  });

  it("resolves report ranges", () => {
    const now = "2026-03-04"; // Wednesday
    expect(resolveRange("thisWeek", now)).toEqual({ from: "2026-03-02", to: "2026-03-08" });
    expect(resolveRange("lastMonth", now)).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(resolveRange("nextMonth", "2026-12-15")).toEqual({ from: "2027-01-01", to: "2027-01-31" });
    expect(resolveRange("custom", now, "2026-03-10", "2026-03-01")).toEqual({ from: "2026-03-10", to: "2026-03-10" });
  });
});
