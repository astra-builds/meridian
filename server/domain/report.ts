/* Checks a floor report before it is saved. Impossible values are blocked;
   unusual ones are allowed once a reason is given. */
import { STAGE_KEYS, type StageKey } from "../../shared/enums.js";
import { calendarOf } from "./calendar.js";
import { dayName, num } from "./format.js";
import { assess, type Order } from "./health.js";
import { effectiveReports } from "./progress.js";
import type { Rows } from "./rows.js";
import { shippingOf } from "./shipping.js";

export type ReportDraft = { stage: StageKey; lineId: string; reportDate: string; good: number; reject: number; rework: number; downtimeMin: number };
export const UNUSUAL_FACTOR = 1.5;

const sum = (ns: number[]) => ns.reduce((a, b) => a + b, 0);
const title = (s: string) => s[0].toUpperCase() + s.slice(1);

export function checkReport(rows: Rows, order: Order, draft: ReportDraft, today: string) {
  const all = effectiveReports(rows.productionReports.filter((r) => r.orderId === order.id));
  const duplicate = all.find((r) => r.stage === draft.stage && r.lineId === draft.lineId && r.reportDate === draft.reportDate) ?? null;
  const others = all.filter((r) => r !== duplicate);
  const total = (stage: StageKey) => sum(others.filter((r) => r.stage === stage).map((r) => r.good)) + (stage === draft.stage ? draft.good : 0);

  const errors: string[] = [];
  const warnings: string[] = [];
  if ([draft.good, draft.reject, draft.rework, draft.downtimeMin].some((n) => !Number.isInteger(n) || n < 0)) errors.push("Quantities and minutes must be whole numbers, zero or more.");
  if (draft.downtimeMin > 1440) errors.push("Downtime cannot exceed 1,440 minutes in a day.");
  if (draft.reportDate > today) errors.push("A report cannot be dated after today.");
  else if (!calendarOf(rows).isWorkingDay(draft.reportDate)) errors.push(`${dayName(draft.reportDate)} is not a working day.`);
  if (errors.length) return { errors, warnings, duplicate };

  const i = STAGE_KEYS.indexOf(draft.stage);
  const before = STAGE_KEYS[i - 1];
  const after = STAGE_KEYS[i + 1];
  if (total(draft.stage) > order.qty) errors.push(`${title(draft.stage)} would reach ${num(total(draft.stage))}, above the order's ${num(order.qty)} pieces.`);
  else if (before && total(draft.stage) > total(before)) errors.push(`${title(draft.stage)} would reach ${num(total(draft.stage))}, more than the ${num(total(before))} through ${before}.`);
  if (after && total(after) > total(draft.stage)) errors.push(`${title(after)} already has ${num(total(after))} pieces, more than this would leave in ${draft.stage}.`);
  if (draft.stage === "packing") {
    const { shipped } = shippingOf(rows, order);
    if (total("packing") < shipped) errors.push(`${num(shipped)} pieces have already left, so packing cannot be below that.`);
  }

  const recent = others.filter((r) => r.stage === draft.stage && r.lineId === draft.lineId).sort((a, b) => b.reportDate.localeCompare(a.reportDate)).slice(0, 3);
  const average = recent.length ? sum(recent.map((r) => r.good)) / recent.length : 0;
  if (average && draft.good > average * UNUSUAL_FACTOR) warnings.push(`${num(draft.good)} is ${(draft.good / average).toFixed(1)} times the recent average of ${num(Math.round(average))}.`);
  if (draft.stage === "cutting") {
    const { fabricPieces, problem } = assess(rows, order, today);
    if (!problem && total("cutting") > fabricPieces) warnings.push(`The received fabric is estimated to make only ${num(fabricPieces)} pieces.`);
  }
  return { errors, warnings, duplicate };
}
