import { minutesOfDay } from "../../shared/time";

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
