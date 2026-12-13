/* Working days (invariant 11): Fridays and listed holidays are off. */
export const HOLIDAYS: ReadonlySet<string> = new Set(["2026-12-16"]);

export const addDays = (date: string, n: number) => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

export const isWorkingDay = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay() !== 5 && !HOLIDAYS.has(date);

export const nextWorkingDay = (date: string): string => (isWorkingDay(date) ? date : nextWorkingDay(addDays(date, 1)));

/** Moves n working days forward, or back when n is negative. */
export function addWorkingDays(date: string, n: number) {
  let d = date;
  for (let left = Math.abs(n); left > 0; ) {
    d = addDays(d, Math.sign(n));
    if (isWorkingDay(d)) left--;
  }
  return d;
}

/** Working days d with from <= d <= to. */
export function workingDaysThrough(from: string, to: string) {
  let n = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) if (isWorkingDay(d)) n++;
  return n;
}
