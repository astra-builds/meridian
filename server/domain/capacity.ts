/* Can a factory take one more order? Sewing is the stage that fills up, so load
   is counted in line-days: one sewing line working one normal day. Always
   Estimated. Cutting, finishing and packing are not modelled, and any line is
   taken to be able to sew any style. */
import { addDays, calendarOf, type Calendar } from "./calendar.js";
import { LEGAL_MAX_HOURS } from "./options.js";
import { effectiveReports, stageProgress } from "./progress.js";
import type { Rows } from "./rows.js";
import { shippingOf } from "./shipping.js";

export const REGULAR_HOURS = 8;
/** The most a line can do in a day at the set limit, against a normal one. The limit is an assumption to confirm, not legal advice. */
export const LEGAL_LOAD = LEGAL_MAX_HOURS / REGULAR_HOURS;
/** Working days between the last sewing day and leaving the factory, as in a suggested plan. */
export const AFTER_SEWING = 3;
/** Further ahead than this, an answer means nothing. */
const HORIZON = 250;

export type Load = {
  lines: number;
  /** Pieces one line has been making a day here, from recent reports. Null without any. */
  perLine: number | null;
  /** Line-days already booked, by date. */
  booked: Record<string, number>;
  /** Orders whose pace is unknown, so they are missing from the load. */
  uncounted: number;
};

/** What a factory has already promised, spread over each order's planned sewing days. */
export function loadOf(rows: Rows, factoryId: string, today: string): Load {
  const calendar = calendarOf(rows);
  const mine = rows.orders.filter((o) => o.factoryId === factoryId && !shippingOf(rows, o).closed);
  const pace = (reports: Rows["productionReports"]) => {
    /* A line shared by two orders in a day still worked one day. */
    const days = new Set(reports.map((r) => `${r.lineId} ${r.reportDate}`)).size;
    return days ? reports.reduce((sum, r) => sum + r.good, 0) / days : null;
  };
  const sewing = (orderId: string) => effectiveReports(rows.productionReports.filter((r) => r.orderId === orderId && r.stage === "sewing"));
  const perLine = pace(mine.flatMap((o) => sewing(o.id)));

  const booked: Record<string, number> = {};
  let uncounted = 0;
  for (const order of mine) {
    const plan = rows.orderStages.find((s) => s.orderId === order.id && s.stage === "sewing");
    if (!plan) continue;
    const reports = sewing(order.id);
    const left = Math.max(0, order.qty - (stageProgress([plan], reports)[0]?.good ?? 0));
    if (!left) continue;
    const rate = pace(reports) ?? perLine;
    if (!rate) {
      uncounted += 1;
      continue;
    }
    const from = calendar.nextWorkingDay(plan.plannedStart > today ? plan.plannedStart : today);
    /* Sewing that should already be over is still to be done before the goods leave. */
    const to = plan.plannedEnd >= from ? plan.plannedEnd : order.exFactoryDate >= from ? order.exFactoryDate : from;
    const days = workingDays(calendar, from, to);
    for (const day of days) booked[day] = (booked[day] ?? 0) + left / rate / days.length;
  }
  return { lines: rows.lines.filter((l) => l.factoryId === factoryId && l.stage === "sewing").length, perLine: perLine && Math.round(perLine), booked, uncounted };
}

function workingDays(calendar: Calendar, from: string, to: string) {
  const days: string[] = [];
  for (let day = calendar.nextWorkingDay(from); day <= to && days.length < HORIZON; day = calendar.addWorkingDays(day, 1)) days.push(day);
  return days.length ? days : [calendar.nextWorkingDay(from)];
}

export type Ask = { qty: number; perLine: number; from: string; exFactory: string };
export type Week = { start: string; days: number; before: number; after: number };
export type Answer = {
  verdict: "normal" | "overtime" | "over_limit";
  needs: number;
  weeks: Week[];
  /** The earliest date the goods could leave, in normal hours and with overtime to the limit. */
  earliest: { normal: string | null; overtime: string | null };
};

const TINY = 1e-6;

/** Fits the new order into what is free: normal hours first, then overtime to the limit. What is left over does not fit. */
export function checkOrder(load: Load, calendar: Calendar, ask: Ask): Answer | null {
  if (!load.lines || !(ask.qty > 0) || !(ask.perLine > 0)) return null;
  const needs = ask.qty / ask.perLine;
  const booked = (day: string) => load.booked[day] ?? 0;
  const normal = (day: string) => Math.max(0, load.lines - booked(day));
  const extra = (day: string) => Math.max(0, load.lines * LEGAL_LOAD - Math.max(load.lines, booked(day)));
  const sum = (days: string[], f: (day: string) => number) => days.reduce((total, day) => total + f(day), 0);

  const lastSewing = calendar.addWorkingDays(ask.exFactory, -AFTER_SEWING);
  const window = lastSewing >= ask.from ? workingDays(calendar, ask.from, lastSewing) : [];
  const [free, over] = [sum(window, normal), sum(window, extra)];
  const inNormal = free > 0 ? Math.min(1, needs / free) : 0;
  const inExtra = over > 0 ? Math.min(1, Math.max(0, needs - free) / over) : 0;
  const unplaced = Math.max(0, needs - free - over);
  const verdict = unplaced > TINY ? "over_limit" : needs - free > TINY ? "overtime" : "normal";
  const added = new Map(window.map((day) => [day, normal(day) * inNormal + extra(day) * inExtra + unplaced / window.length]));

  const earliest = (room: (day: string) => number) => {
    let left = needs;
    let day = calendar.nextWorkingDay(ask.from);
    for (let i = 0; i < HORIZON; i++, day = calendar.addWorkingDays(day, 1)) {
      left -= room(day);
      if (left <= TINY) return calendar.addWorkingDays(day, AFTER_SEWING);
    }
    return null;
  };
  const dates = { normal: earliest(normal), overtime: earliest((day) => normal(day) + extra(day)) };

  /* Weeks run Saturday to Friday, as the factory's do. */
  const weeks: Week[] = [];
  const end = [lastSewing, window.at(-1) ?? ask.from].sort().at(-1)!;
  for (let start = saturday(ask.from); start <= end; start = addDays(start, 7)) {
    const days = Array.from({ length: 7 }, (_, i) => addDays(start, i)).filter((d) => calendar.isWorkingDay(d) && d >= ask.from);
    if (!days.length) continue;
    const room = days.length * load.lines;
    const before = sum(days, booked);
    weeks.push({ start, days: days.length, before: before / room, after: (before + sum(days, (d) => added.get(d) ?? 0)) / room });
  }
  return { verdict, needs, weeks, earliest: dates };
}

/** The Saturday that begins a date's week. */
export const saturday = (date: string) => addDays(date, -((new Date(`${date}T00:00:00Z`).getUTCDay() + 1) % 7));
