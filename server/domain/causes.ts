/* Which recorded delays contributed, and by how much? The projection is run
   again without each delay, and without every combination of them. The days an
   order would finish earlier are the estimate. They are signed and never cut off
   at zero, so an odd result shows. Always Estimated: it establishes neither a
   cause nor a liability. A promise whose first date has already passed is taken
   as arriving today, so a supplier's part is never overstated. */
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
  /** Working days earlier the order would finish if only this had not happened.
      Negative if it would finish later; null if that run gives no date. */
  days: number | null;
  /** The least and most it adds over every combination of the other delays.
      Null with too many delays to try them all, or when a run gives no date. */
  range?: { low: number; high: number } | null;
};
export type Without = { likely: string; days: number; makesVessel: boolean };
export type Causes = {
  days: number;
  likely: string;
  agreed: string;
  cutoff: string;
  missesVessel: boolean;
  causes: Cause[];
  /** The order's lateness less what all the delays add together. Below zero, the
      plan had room that the delays used up. Null when that cannot be estimated. */
  other: number | null;
  /** What the delays add together beyond the sum of each alone. Absent from
      decisions kept before this was worked out. */
  shared?: number | null;
  /** The order without any delay from a supplier the buyer chose. `days` is below zero when early. */
  withoutBuyer: Without | null;
  /** The vessel would also have been made without only the factory's own delays. */
  oursAlone?: boolean;
};

/** More delays than this and the combinations are not all tried. */
export const MOST_DELAYS = 5;

/** `gain` gives the working days won back without a set of delays, as a bit mask.
    Shared days are never divided: who bears them is for people to agree. */
export function contributions(total: number, count: number, gain: (without: number) => number | null) {
  const known = new Map<number, number | null>([[0, 0]]);
  const of = (set: number) => {
    if (!known.has(set)) known.set(set, gain(set));
    return known.get(set)!;
  };
  const every = (1 << count) - 1;
  const alone = Array.from({ length: count }, (_, i) => of(1 << i));
  const together = of(every);
  const ranges = alone.map((_, i) => {
    if (count > MOST_DELAYS) return null;
    const added: number[] = [];
    for (let set = 0; set <= every; set++) {
      if (set & (1 << i)) continue;
      const [before, after] = [of(set), of(set | (1 << i))];
      if (before === null || after === null) return null;
      added.push(after - before);
    }
    return { low: Math.min(...added), high: Math.max(...added) };
  });
  const sum = alone.reduce<number | null>((n, x) => (n === null || x === null ? null : n + x), 0);
  return { alone, ranges, shared: together === null || sum === null ? null : together - sum, other: together === null ? null : total - together };
}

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
  /** Working days from one date to another, below zero when it is earlier. */
  const between = (from: string, to: string) => (to >= from ? workingDaysThrough(from, to) - 1 : 1 - workingDaysThrough(to, from));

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

  /** When it would finish with these promises kept and, if asked, the floor on its plan. */
  const finishWithout = (groups: Moved[], floor: boolean): string | null => {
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
    return finish;
  };

  const total = health.slipDays;
  const groups = [...moved.entries()];
  const floorBit = behind.length ? 1 << groups.length : 0;
  const found = contributions(total, groups.length + (behind.length ? 1 : 0), (set) => {
    const finish = finishWithout(groups.filter((_, i) => set & (1 << i)).map(([, g]) => g), !!(set & floorBit));
    return finish === null ? null : between(finish, likely);
  });
  const causes: Cause[] = groups.map(([key, group], i) => ({
    key,
    side: group.side,
    title: `${rows.suppliers.find((s) => s.id === group.supplierId)?.name ?? "The supplier"} changed its date`,
    facts: group.facts,
    days: found.alone[i],
    range: found.ranges[i],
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
      days: found.alone[groups.length],
      range: found.ranges[groups.length],
    });
  }
  const buyers = groups.map(([, g]) => g).filter((g) => g.side === "buyer");
  const ours = groups.map(([, g]) => g).filter((g) => g.side === "factory");
  const kept = buyers.length ? finishWithout(buyers, false) : null;
  const own = ours.length || behind.length ? finishWithout(ours, true) : null;
  return {
    days: total, likely, agreed: order.exFactoryDate, cutoff: order.shipCutoff, missesVessel: health.missesVessel,
    causes: causes.sort((a, b) => (b.days ?? -Infinity) - (a.days ?? -Infinity)),
    other: found.other,
    shared: found.shared,
    withoutBuyer: kept ? { likely: kept, days: between(order.exFactoryDate, kept), makesVessel: kept <= order.shipCutoff } : null,
    oursAlone: !!own && own <= order.shipCutoff,
  };
}

/** There is a cost to discuss only if the vessel would have been made without the
    delay of a supplier the buyer chose, and taking it away does help. */
export const buyerLostVessel = (c: Causes | null | undefined) => !!c && c.missesVessel && !!c.withoutBuyer?.makesVessel && c.withoutBuyer.days < c.days;

export type Approval = Rows["approvals"][number] & { lateDays: number };
/** What the buyer was asked to approve, and how many working days late they were. */
export function approvalsOf(rows: Rows, orderId: string, today: string): Approval[] {
  const { workingDaysThrough } = calendarOf(rows);
  return current(rows.approvals.filter((a) => a.orderId === orderId)).map((a) => {
    const until = a.answeredOn ?? today;
    return { ...a, lateDays: until > a.answerDue ? workingDaysThrough(a.answerDue, until) - 1 : 0 };
  });
}
