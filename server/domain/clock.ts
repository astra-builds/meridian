/* The only source of "now" (invariant 9). The sample's clock is frozen and moves
   only when someone does something, so a long Q&A changes nothing. A company's
   own records use the real date and time in Dhaka. */
export const DEMO_TODAY = "2026-12-21";
export const START_MINUTES = 9 * 60 + 41;
export const MINUTES_PER_ACTION = 2;

const pad = (n: number) => String(n).padStart(2, "0");

/** ISO instant in Dhaka time for a date and minutes after midnight. */
export const instant = (date: string, minutes: number) => `${date}T${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}:00+06:00`;

/** The date and instant in Dhaka (UTC+6, no summer time). */
export function dhakaNow(ms: number) {
  const local = new Date(ms + 6 * 3_600_000).toISOString();
  return { today: local.slice(0, 10), at: `${local.slice(0, 19)}+06:00` };
}
