/* Whose delay is it? The projection is run again with one delay taken away at a
   time; the days it wins back are that delay's. Code only, always Estimated.
   Only delays that still hold the order back are counted, and a promise whose
   first date has already passed is taken as arriving today, so a supplier's
   share is never overstated. */
import { STAGE_KEYS } from "../../shared/enums.js";
import { calendarOf } from "./calendar.js";
import { dayName, num } from "./format.js";
import { BEHIND_LIMIT, assess, type Evidence, type Health, type Order } from "./health.js";
import { current } from "./history.js";
import { projectFinish } from "./projection.js";
import type { Rows } from "./rows.js";

export type Side = "buyer" | "factory";
export type Fact = { text: string; source: string; evidence: Evidence };
export type Cause = {
  key: string;
  side: Side;
  title: string;
  facts: Fact[];
  /** Working days won back if only this had not happened. */
  days: number;
};
export type Without = { likely: string; days: number; makesVessel: boolean };
export type Causes = {
  days: number;
  likely: string;
  agreed: string;
  cutoff: string;
  missesVessel: boolean;
  causes: Cause[];
  /** Days that no single cause explains: several at once, or the plan itself. */
  other: number;
  /** The order as it would stand without any delay on the buyer's side. */
  withoutBuyer: Without | null;
};

type Promised = Rows["materialEvents"][number];

/** The first promise in a chain of changed ones. */
const firstOf = (events: Promised[], live: Promised) => {
  let first = live;
  for (let old = events.find((e) => e.id === first.supersedesId); old; old = events.find((e) => e.id === first.supersedesId)) first = old;
  return first;
};

export function causesOf(rows: Rows, order: Order, today: string, health: Health = assess(rows, order, today)): Causes | null {
  const { likely } = health.projected;
  if (!likely || health.problem || health.closed || health.slipDays <= 0) return null;
  const { workingDaysThrough, addWorkingDays } = calendarOf(rows);
  const slipOf = (date: string) => (date > order.exFactoryDate ? workingDaysThrough(order.exFactoryDate, date) - 1 : 0);

  /* Promises that moved later, one cause per supplier and side: three colours
     from one mill are one delay, and none of them alone would win a day back. */
  type Moved = { side: Side; supplierId: string; dates: Map<string, string>; facts: Fact[] };
  const moved = new Map<string, Moved>();
  for (const m of health.materials.filter((x) => x.outstanding > 0)) {
    for (const live of m.promises) {
      const first = firstOf(m.events, live);
      if (live.date <= first.date) continue;
      const side: Side = m.chosenBy ?? "factory";
      const key = `${side}:${m.supplierId}`;
      const group: Moved = moved.get(key) ?? { side, supplierId: m.supplierId, dates: new Map(), facts: [] };
      group.dates.set(live.id, first.date);
      group.facts.push({
        text: `${m.item}${m.colour ? ` (${m.colour})` : ""} moved from ${dayName(first.date)} to ${dayName(live.date)}.`,
        source: `First promise recorded ${dayName(first.recordedAt.slice(0, 10))}, change recorded ${live.recordedAt.slice(11, 16)} on ${dayName(live.recordedAt.slice(0, 10))}`,
        evidence: { type: "material_event", id: live.id },
      });
      moved.set(key, group);
    }
  }

  /* Stages the floor is behind on, by the same limit as the "behind plan" rule. */
  const yesterday = addWorkingDays(today, -1);
  const behind = health.stages.flatMap((st) => {
    const plan = rows.orderStages.find((x) => x.orderId === order.id && x.stage === st.stage)!;
    const planned = plan.plannedStart > yesterday ? 0 : Math.min(plan.targetQty, plan.dailyPlan * workingDaysThrough(plan.plannedStart, yesterday));
    return planned && st.good < planned * (1 - BEHIND_LIMIT) && st.good < plan.targetQty ? [{ stage: st.stage, good: st.good, planned, daily: plan.dailyPlan }] : [];
  });

  /** The order with these promises kept and, if asked, the floor on its plan. */
  const without = (groups: Moved[], floor: boolean): Without | null => {
    const dates = new Map(groups.flatMap((g) => [...g.dates]));
    const again = dates.size ? assess({ ...rows, materialEvents: rows.materialEvents.map((e) => (dates.has(e.id) ? { ...e, date: dates.get(e.id)! } : e)) }, order, today) : health;
    let finish = again.projected.likely;
    if (floor && behind.length) {
      const { input } = again;
      const of = (stage: string) => behind.find((b) => b.stage === stage);
      const each = <T,>(f: (k: (typeof STAGE_KEYS)[number]) => T) => Object.fromEntries(STAGE_KEYS.map((k) => [k, f(k)])) as Record<(typeof STAGE_KEYS)[number], T>;
      finish = projectFinish({
        ...input,
        remaining: each((k) => Math.max(0, input.remaining[k] - (of(k) ? of(k)!.planned - of(k)!.good : 0))),
        rates: each((k) => Math.max(input.rates[k], of(k)?.daily ?? 0)),
        holds: each((k) => ({ ...input.holds[k], now: Math.max(0, input.holds[k].now - (of(k) ? of(k)!.planned - of(k)!.good : 0)) })),
      });
    }
    return finish ? { likely: finish, days: slipOf(finish), makesVessel: finish <= order.shipCutoff } : null;
  };

  const total = health.slipDays;
  const won = (w: Without | null) => Math.max(0, total - (w?.days ?? total));
  const causes: Cause[] = [...moved].map(([key, group]) => ({
    key,
    side: group.side,
    title: `${rows.suppliers.find((s) => s.id === group.supplierId)?.name ?? "The supplier"} changed its date`,
    facts: group.facts,
    days: won(without([group], false)),
  }));
  if (behind.length) {
    causes.push({
      key: "floor",
      side: "factory",
      title: "The floor is behind its plan",
      facts: behind.map((b) => {
        const last = current(rows.productionReports.filter((r) => r.orderId === order.id && r.stage === b.stage).map((r) => ({ ...r, supersedesId: r.correctsId }))).sort((x, y) => y.reportDate.localeCompare(x.reportDate))[0];
        return {
          text: `${b.stage[0].toUpperCase()}${b.stage.slice(1)} has made ${num(b.good)} of ${num(b.planned)} planned by ${dayName(yesterday)}.`,
          source: "Floor reports against the production plan",
          evidence: { type: "production_report", id: last?.id ?? "" },
        };
      }),
      days: won(without([], true)),
    });
  }
  const buyers = [...moved.values()].filter((g) => g.side === "buyer");
  return {
    days: total, likely, agreed: order.exFactoryDate, cutoff: order.shipCutoff, missesVessel: health.missesVessel,
    causes: causes.sort((a, b) => b.days - a.days),
    other: Math.max(0, total - causes.reduce((sum, c) => sum + c.days, 0)),
    withoutBuyer: buyers.length ? without(buyers, false) : null,
  };
}

/** Asking the buyer to share is fair only if the vessel was lost on their side. */
export const buyerLostVessel = (c: Causes | null | undefined) => !!c && c.missesVessel && !!c.withoutBuyer?.makesVessel;

export type Approval = Rows["approvals"][number] & { lateDays: number };
/** What the buyer was asked to approve, and how many working days late they were. */
export function approvalsOf(rows: Rows, orderId: string, today: string): Approval[] {
  const { workingDaysThrough } = calendarOf(rows);
  return current(rows.approvals.filter((a) => a.orderId === orderId)).map((a) => {
    const until = a.answeredOn ?? today;
    return { ...a, lateDays: until > a.answerDue ? workingDaysThrough(a.answerDue, until) - 1 : 0 };
  });
}
