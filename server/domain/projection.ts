/* When will packing finish? A simple stage pipeline, always labelled Estimated.
   Work starts today; a stage finishes at least one working day after the one
   before it; fabric that has not arrived is usable a day after its promised date. */
import { STAGE_KEYS, type StageKey } from "../../shared/enums.js";
import { addWorkingDays, nextWorkingDay } from "./calendar.js";

export type ProjectionInput = {
  today: string;
  remaining: Record<StageKey, number>;
  rates: Record<StageKey, number>;
  /** Pieces still to cut that the fabric in hand allows. */
  cuttableNow: number;
  /** Promised arrival of the missing material: null when nothing covers it. */
  fabricEta: string | null;
  inspectionDays?: number;
};

const later = (a: string, b: string) => (a > b ? a : b);
const finishOn = (start: string, qty: number, rate: number) => addWorkingDays(nextWorkingDay(start), Math.ceil(qty / rate) - 1);

/** The date packing finishes, or null when it cannot be estimated. */
export function projectFinish({ today, remaining, rates, cuttableNow, fabricEta, inspectionDays = 1 }: ProjectionInput): string | null {
  let previous: string | null = null;
  for (const stage of STAGE_KEYS) {
    const left = remaining[stage];
    if (left <= 0) continue;
    if (!(rates[stage] > 0)) return null;
    let finish: string;
    if (stage === "cutting" && left > cuttableNow) {
      if (!fabricEta) return null;
      const afterNow = cuttableNow > 0 ? addWorkingDays(finishOn(today, cuttableNow, rates.cutting), 1) : today;
      const ready = addWorkingDays(nextWorkingDay(later(fabricEta, today)), inspectionDays);
      finish = finishOn(later(afterNow, ready), left - cuttableNow, rates.cutting);
    } else {
      finish = finishOn(today, left, rates[stage]);
      if (previous) finish = later(finish, addWorkingDays(previous, 1));
    }
    previous = finish;
  }
  return previous ?? today;
}
