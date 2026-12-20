/* When will packing finish? A simple stage pipeline, always labelled Estimated.
   A stage works from today, or from its planned start if it has not begun; it finishes at least one working day after the one
   before it; material that has not arrived is usable a day after its promised date. */
import { STAGE_KEYS, type StageKey } from "../../shared/enums.js";
import type { Calendar } from "./calendar.js";

export type ProjectionInput = {
  calendar: Calendar;
  today: string;
  /** The earliest each stage can work: today, or its planned start if it has not begun. */
  starts: Record<StageKey, string>;
  remaining: Record<StageKey, number>;
  rates: Record<StageKey, number>;
  /** Per stage: pieces the material in hand still allows, and when the rest is
      promised. A null date means nothing covers it. */
  holds: Record<StageKey, { now: number; eta: string | null }>;
  inspectionDays?: number;
  /** The share of a normal day's output a stage reaches on a date, 1 being normal.
      Only a simulation sets it. */
  output?: Output;
};
export type Output = (date: string, stage: StageKey) => number;

/** Beyond this many working days a date means nothing. */
const LONGEST = 1000;
const later = (a: string, b: string) => (a > b ? a : b);

/** The date packing finishes, or null when it cannot be estimated. */
export function projectFinish(input: ProjectionInput): string | null {
  const finishes = stageFinishes(input);
  return finishes && (Object.values(finishes).at(-1) ?? input.today);
}

/** The date each unfinished stage is done, or null when that cannot be estimated. */
export function stageFinishes({ calendar, today, starts, remaining, rates, holds, inspectionDays = 1, output }: ProjectionInput): Partial<Record<StageKey, string>> | null {
  const { addWorkingDays, nextWorkingDay } = calendar;
  let previous: string | null = null;
  const finishes: Partial<Record<StageKey, string>> = {};
  for (const stage of STAGE_KEYS) {
    const finishOn = (start: string, qty: number, rate: number): string | null => {
      if (!output) return addWorkingDays(nextWorkingDay(start), Math.ceil(qty / rate) - 1);
      let day = nextWorkingDay(start);
      for (let done = 0, n = 0; n < LONGEST; n++, day = addWorkingDays(day, 1)) {
        done += rate * output(day, stage);
        if (done >= qty - 1e-6) return day;
      }
      return null;
    };
    const left = remaining[stage];
    if (left <= 0) continue;
    if (!(rates[stage] > 0) || left / rates[stage] > LONGEST) return null;
    let finish: string | null;
    const { now, eta } = holds[stage];
    if (left > now) {
      if (!eta) return null;
      const used = now > 0 ? finishOn(starts[stage], now, rates[stage]) : null;
      if (now > 0 && !used) return null;
      const afterNow = used ? addWorkingDays(used, 1) : starts[stage];
      const ready = addWorkingDays(nextWorkingDay(later(eta, today)), inspectionDays);
      finish = finishOn(later(afterNow, ready), left - now, rates[stage]);
    } else {
      finish = finishOn(starts[stage], left, rates[stage]);
    }
    if (!finish) return null;
    if (previous) finish = later(finish, addWorkingDays(previous, 1));
    previous = finishes[stage] = finish;
  }
  return finishes;
}

/** Pieces a stage can add from today to a date, at its pace. */
export function madeThrough({ calendar, today, rates, output }: ProjectionInput, stage: StageKey, to: string, rate = rates[stage]): number {
  if (today > to) return 0;
  if (!output) return calendar.workingDaysThrough(today, to) * rate;
  let made = 0;
  for (let day = calendar.nextWorkingDay(today); day <= to; day = calendar.addWorkingDays(day, 1)) made += rate * output(day, stage);
  return Math.floor(made + 1e-6);
}

/** The latest day this stage's missing material can arrive for packing to still
    finish by the deadline, or null when even arriving today is too late. */
export function latestArrival(input: ProjectionInput, stage: StageKey, others: string | null, deadline: string): string | null {
  const { calendar, today, holds } = input;
  for (let day = deadline; day >= today; day = calendar.addWorkingDays(day, -1)) {
    const eta = others && others > day ? others : day;
    const finish = projectFinish({ ...input, holds: { ...holds, [stage]: { now: holds[stage].now, eta } } });
    if (finish && finish <= deadline) return day;
  }
  return null;
}
