import { iso, minutesOfDay, weekday } from "../../shared/time";

/**
 * Minutes late for a shift's first clock-in: the whole delay from the shift start, once it is
 * greater than the policy's "Late Mark After" minutes; otherwise 0.
 */
export function lateBy(clockInMinutes: number, shiftStart: string, lateMarkAfter: number) {
  const delay = clockInMinutes - minutesOfDay(shiftStart);
  return delay > lateMarkAfter ? delay : 0;
}

/** Longest a shift may last; a forgotten one is closed with the time it really ended. */
export const MAX_SHIFT_MS = 24 * 3_600_000;

export const workedMinutes = (inAt: Date, outAt: Date | null) => (outAt ? Math.floor((outAt.getTime() - inAt.getTime()) / 60_000) : null);

/** The break a work policy schedules on a date; none on a day it does not work. */
export function breakOn(policy: { days: unknown } | null | undefined, date: string) {
  const day = (policy?.days as { working: boolean; breakMinutes: number }[] | undefined)?.[weekday(date)];
  return day?.working ? day.breakMinutes : 0;
}

interface Shift { id: string; employeeId: string; date: Date; inAt: Date; outAt: Date | null }

/**
 * Net time per day: the day's finished shifts together, less the scheduled break once they are
 * longer than it. The figure is keyed by the day's first shift, so it is counted once.
 */
export function dayFigures(shifts: Shift[], breakOf: (employeeId: string, date: string) => number) {
  const days = new Map<string, { first: Shift; worked: number }>();
  for (const shift of shifts) {
    const key = `${shift.employeeId}:${iso(shift.date)}`;
    const day = days.get(key) ?? { first: shift, worked: 0 };
    if (shift.inAt < day.first.inAt) day.first = shift;
    day.worked += workedMinutes(shift.inAt, shift.outAt) ?? 0;
    days.set(key, day);
  }
  return new Map([...days.values()].filter((d) => d.worked > 0).map(({ first, worked }) => {
    const scheduled = breakOf(first.employeeId, iso(first.date));
    const taken = worked > scheduled ? scheduled : 0;
    return [first.id, { breakMinutes: taken, netMinutes: worked - taken }] as const;
  }));
}

export interface Point { latitude: number; longitude: number }

/** Distance over the Earth's surface in metres. */
export function distanceMetres(a: Point, b: Point) {
  const rad = (degrees: number) => (degrees * Math.PI) / 180;
  const half = Math.sin(rad(b.latitude - a.latitude) / 2) ** 2
    + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(rad(b.longitude - a.longitude) / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(half)));
}
