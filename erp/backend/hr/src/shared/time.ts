/**
 * Dates are "yyyy-mm-dd" strings (stored as DATE at UTC midnight). Instants are UTC
 * (timestamptz); a company's time zone decides which day and clock time an instant falls on.
 */
export const TIME_ZONES = ["Asia/Karachi", "Europe/London"] as const;
export type TimeZone = (typeof TIME_ZONES)[number];

export const iso = (d: Date) => d.toISOString().slice(0, 10);
export const utcDate = (day: string) => new Date(`${day}T00:00:00.000Z`);

export function addDays(day: string, days: number) {
  const d = utcDate(day);
  d.setUTCDate(d.getUTCDate() + days);
  return iso(d);
}

/** The same day of the month later on, or the last day of a shorter month. */
export function addMonths(day: string, months: number) {
  const d = utcDate(day);
  const target = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months, 1));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d.getUTCDate(), last));
  return iso(target);
}

/** Monday = 0 ... Sunday = 6. */
export const weekday = (day: string) => (utcDate(day).getUTCDay() + 6) % 7;
export const weekStart = (day: string) => addDays(day, -weekday(day));

export function eachDay(from: string, to: string) {
  const days: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);
  return days;
}

const formats = new Map<string, Intl.DateTimeFormat>();
function format(timeZone: string) {
  let f = formats.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
    formats.set(timeZone, f);
  }
  return f;
}

/** The wall-clock day, time and minute of the day of an instant in a time zone. */
export function localParts(at: Date, timeZone: string) {
  const part = Object.fromEntries(format(timeZone).formatToParts(at).map((p) => [p.type, p.value]));
  return { date: `${part.year}-${part.month}-${part.day}`, time: `${part.hour}:${part.minute}`, minutes: Number(part.hour) * 60 + Number(part.minute) };
}

export const today = (timeZone: string) => localParts(new Date(), timeZone).date;

/** The instant shown as `day time` on the company's clocks. */
export function zonedToUtc(day: string, time: string, timeZone: string) {
  const wanted = Date.parse(`${day}T${time}:00.000Z`);
  const offsetAt = (instant: number) => {
    const p = localParts(new Date(instant), timeZone);
    return Date.parse(`${p.date}T${p.time}:00.000Z`) - instant;
  };
  // Twice, so a guess that lands across a clock change is corrected.
  const first = wanted - offsetAt(wanted);
  return new Date(wanted - offsetAt(first));
}

export const minutesOfDay = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
/** 135 -> "2h 15m". */
export const duration = (minutes: number) => `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m`;
