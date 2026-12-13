/* Working days (invariant 11): Fridays and the company's listed holidays are off. */
import type { Rows } from "./rows.js";

export const addDays = (date: string, n: number) => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

export function makeCalendar(holidays: Iterable<string>) {
  const off = new Set(holidays);
  const isWorkingDay = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay() !== 5 && !off.has(date);
  const nextWorkingDay = (date: string) => {
    let d = date;
    for (let steps = 0; !isWorkingDay(d); steps++) {
      if (steps >= 3660) throw new RangeError("No working day found in range.");
      d = addDays(d, 1);
    }
    return d;
  };
  /** Moves n working days forward, or back when n is negative. */
  const addWorkingDays = (date: string, n: number) => {
    if (!Number.isFinite(n)) throw new RangeError("Working day offset must be finite.");
    let d = date;
    for (let left = Math.trunc(Math.abs(n)); left > 0; ) {
      d = addDays(d, Math.sign(n));
      if (isWorkingDay(d)) left--;
    }
    return d;
  };
  /** Working days d with from <= d <= to. */
  const workingDaysThrough = (from: string, to: string) => {
    let n = 0;
    for (let d = from; d <= to; d = addDays(d, 1)) if (isWorkingDay(d)) n++;
    return n;
  };
  return { isWorkingDay, nextWorkingDay, addWorkingDays, workingDaysThrough };
}
export type Calendar = ReturnType<typeof makeCalendar>;

const made = new WeakMap<object, Calendar>();
/** The calendar of these records, made once per load. */
export function calendarOf({ holidays }: Pick<Rows, "holidays">): Calendar {
  let calendar = made.get(holidays);
  if (!calendar) made.set(holidays, (calendar = makeCalendar(holidays.map((h) => h.date))));
  return calendar;
}
