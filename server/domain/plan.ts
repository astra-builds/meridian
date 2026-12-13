/* The production plan of a new order: a first suggestion, and when a stage ends. */
import { STAGE_KEYS } from "../../shared/enums.js";
import type { Calendar } from "./calendar.js";

/** Working days a stage takes at its daily output. */
export const stageDays = (qty: number, daily: number) => Math.ceil(qty / Math.max(1, daily));
export const stageEnd = ({ addWorkingDays }: Calendar, start: string, qty: number, daily: number) => addWorkingDays(start, stageDays(qty, daily) - 1);

const LEAD = { cutting: 6, sewing: 3, finishing: 1, packing: 0 };
const DAYS = 8;

/** Works back from the ex-factory date, each stage taking eight working days. A starting point to edit. */
export function suggestPlan({ addWorkingDays, isWorkingDay }: Calendar, qty: number, exFactoryDate: string) {
  const last = isWorkingDay(exFactoryDate) ? exFactoryDate : addWorkingDays(exFactoryDate, -1);
  const daily = Math.max(1, Math.ceil(qty / DAYS));
  return STAGE_KEYS.map((stage) => ({ stage, start: addWorkingDays(last, -LEAD[stage] - stageDays(qty, daily) + 1), daily }));
}
