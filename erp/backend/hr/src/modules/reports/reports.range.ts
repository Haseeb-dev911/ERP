import { addDays, addMonths, weekStart } from "../../shared/time";

export const RANGES = ["today", "tomorrow", "thisWeek", "lastWeek", "nextWeek", "thisMonth", "lastMonth", "nextMonth", "custom"] as const;
export type Range = (typeof RANGES)[number];

/** Weeks run Monday to Sunday; months are calendar months. */
export function resolveRange(range: Range, now: string, from?: string, to?: string): { from: string; to: string } {
  const week = (offset: number) => {
    const monday = addDays(weekStart(now), offset * 7);
    return { from: monday, to: addDays(monday, 6) };
  };
  const month = (offset: number) => {
    const first = addMonths(`${now.slice(0, 7)}-01`, offset);
    return { from: first, to: addDays(addMonths(first, 1), -1) };
  };
  switch (range) {
    case "today": return { from: now, to: now };
    case "tomorrow": return { from: addDays(now, 1), to: addDays(now, 1) };
    case "thisWeek": return week(0);
    case "lastWeek": return week(-1);
    case "nextWeek": return week(1);
    case "thisMonth": return month(0);
    case "lastMonth": return month(-1);
    case "nextMonth": return month(1);
    case "custom": {
      const start = from ?? to ?? now;
      return { from: start, to: to && to >= start ? to : start };
    }
  }
}
