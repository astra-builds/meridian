/* When will packing finish? A simple stage pipeline, always labelled Estimated.
   Work starts today; a stage finishes at least one working day after the one
   before it; material that has not arrived is usable a day after its promised date. */
import { STAGE_KEYS, type StageKey } from "../../shared/enums.js";
import { addWorkingDays, nextWorkingDay } from "./calendar.js";

export type ProjectionInput = {
  today: string;
  remaining: Record<StageKey, number>;
  rates: Record<StageKey, number>;
  /** Per stage: pieces the material in hand still allows, and when the rest is
      promised. A null date means nothing covers it. */
  holds: Record<StageKey, { now: number; eta: string | null }>;
  inspectionDays?: number;
};

/** Beyond this many working days a date means nothing. */
const LONGEST = 1000;
const later = (a: string, b: string) => (a > b ? a : b);
const finishOn = (start: string, qty: number, rate: number) => addWorkingDays(nextWorkingDay(start), Math.ceil(qty / rate) - 1);

/** The date packing finishes, or null when it cannot be estimated. */
export function projectFinish({ today, remaining, rates, holds, inspectionDays = 1 }: ProjectionInput): string | null {
  let previous: string | null = null;
  for (const stage of STAGE_KEYS) {
    const left = remaining[stage];
    if (left <= 0) continue;
    if (!(rates[stage] > 0) || left / rates[stage] > LONGEST) return null;
    let finish: string;
    const { now, eta } = holds[stage];
    if (left > now) {
      if (!eta) return null;
      const afterNow = now > 0 ? addWorkingDays(finishOn(today, now, rates[stage]), 1) : today;
      const ready = addWorkingDays(nextWorkingDay(later(eta, today)), inspectionDays);
      finish = finishOn(later(afterNow, ready), left - now, rates[stage]);
    } else {
      finish = finishOn(today, left, rates[stage]);
    }
    if (previous) finish = later(finish, addWorkingDays(previous, 1));
    previous = finish;
  }
  return previous ?? today;
}
