/* What if something goes wrong? One supposed event, tried against every open
   order with the projection and options the rest of Meridian uses. In memory
   only: nothing here is recorded, and nothing here has happened. Each order is
   tried by itself, so a total is a sum of separate estimates and not the best
   plan for a factory. */
import { calendarOf } from "./calendar.js";
import { dayName, num, usd } from "./format.js";
import { assess, type Health, type Order } from "./health.js";
import { current } from "./history.js";
import { CONDITION_LABELS, buildOptions, inputsOf, type Option, belowAir } from "./options.js";
import { projectFinish, type Output } from "./projection.js";
import type { Rows } from "./rows.js";
import { STAGE_KEYS, type StageKey } from "../../shared/enums.js";

export type Loss = { kind: "closed" | "percent" | "lines"; /** Percent of output kept, or sewing lines stopped. */ amount: number; days: number };
export type Disruption = {
  /** Null for every factory. */
  factoryId: string | null;
  loss: Loss | null;
  supplier: { id: string; days: number } | null;
};
/** Past this many working days a buffer is only called "more than". */
export const MOST_BUFFER = 30;
export const MOST_DAYS = 60;

export type Cost =
  | { kind: "priced"; option: Option; amount: number }
  /** Rates or weights are missing, so there is no figure. Never zero. */
  | { kind: "unpriced"; missing: string[] }
  /** Nothing but waiting for a later vessel, whose discount is unknown. */
  | { kind: "wait" }
  | { kind: "none" };
export type Line = { label: string; text: string };
export type Tried = {
  order: Order;
  before: Health;
  after: Health;
  options: Option[];
  /** `lost`: this event makes it miss. `already`: it was going to. */
  outcome: "lost" | "already" | "kept";
  /** Working days later it would finish. Null when either date cannot be estimated. */
  later: number | null;
  /** Working days from finishing to the cut-off, below zero once it is missed. */
  room: number | null;
  cost: Cost;
  working: Line[];
};
export type Trial = { tried: Tried[]; /** Orders that cannot be calculated at all. */ skipped: string[]; total: number; priced: number; unpriced: number; waiting: number };

const days = (n: number) => `${num(n)} working ${n === 1 ? "day" : "days"}`;

/** The working days an event lasts, from today. Fridays and holidays are never counted. */
function datesOf(rows: Rows, today: string, count: number) {
  const { nextWorkingDay, addWorkingDays } = calendarOf(rows);
  const dates: string[] = [];
  for (let day = nextWorkingDay(today); dates.length < Math.min(count, MOST_DAYS); day = addWorkingDays(day, 1)) dates.push(day);
  return dates;
}
const sewingLines = (rows: Rows, factoryId: string) => rows.lines.filter((l) => l.factoryId === factoryId && l.stage === "sewing").length;

/** What is left of a normal day while the loss lasts: every stage, or sewing alone. */
export function kept(rows: Rows, factoryId: string, loss: Loss): { share: number; stages: readonly StageKey[] } {
  if (loss.kind === "closed") return { share: 0, stages: STAGE_KEYS };
  if (loss.kind === "percent") return { share: Math.min(1, Math.max(0, loss.amount / 100)), stages: STAGE_KEYS };
  const lines = sewingLines(rows, factoryId);
  return { share: lines ? Math.max(0, lines - loss.amount) / lines : 1, stages: ["sewing"] };
}

/** Working days the whole order could stop, starting today, and still be projected
    to make its cut-off. Null when it is missed already, has no date, or is packed. */
export function bufferOf(health: Health, order: Order, today: string): number | null {
  if (health.problem || health.missesVessel || !health.projected.likely || health.input.remaining.packing <= 0) return null;
  const { nextWorkingDay, addWorkingDays } = health.input.calendar;
  const stopped = new Set<string>();
  let day = nextWorkingDay(today);
  for (let n = 0; n < MOST_BUFFER; n++, day = addWorkingDays(day, 1)) {
    stopped.add(day);
    const finish = projectFinish({ ...health.input, output: (date) => (stopped.has(date) ? 0 : 1) });
    if (!finish || finish > order.shipCutoff) return n;
  }
  return MOST_BUFFER;
}

/** An order's part of each lost day's output. Null on a day it has no work. */
export type Parts = (number | null)[];
const averageOf = (parts: Parts) => {
  const worked = parts.filter((p): p is number => p !== null);
  return worked.length ? worked.reduce((a, b) => a + b, 0) / worked.length : 0;
};

/** Tries an event on these orders. `share` gives an order its own part of what is
    left on each day of the loss; without it every order keeps the same part. */
export function tryDisruption(rows: Rows, orders: Order[], today: string, event: Disruption, share?: Map<string, Parts>): Trial {
  const { addWorkingDays, workingDaysThrough } = calendarOf(rows);
  const between = (from: string, to: string) => (to >= from ? workingDaysThrough(from, to) - 1 : 1 - workingDaysThrough(to, from));
  const dates = event.loss ? datesOf(rows, today, event.loss.days) : [];
  const index = new Map(dates.map((d, i) => [d, i]));

  /* A late supplier: every promise of theirs still to come moves by so many days. */
  const moves = new Map<string, { from: string; to: string }>();
  if (event.supplier && event.supplier.days > 0) {
    const theirs = new Set(rows.materialRequirements.filter((m) => m.supplierId === event.supplier!.id).map((m) => m.id));
    for (const e of current(rows.materialEvents.filter((x) => theirs.has(x.requirementId)))) {
      if (e.kind !== "commitment" || e.date < today) continue;
      moves.set(e.id, { from: e.date, to: addWorkingDays(e.date, event.supplier.days) });
    }
  }
  const supposed: Rows = moves.size ? { ...rows, materialEvents: rows.materialEvents.map((e) => (moves.has(e.id) ? { ...e, date: moves.get(e.id)!.to } : e)) } : rows;

  const skipped: string[] = [];
  const tried = orders.flatMap((order): Tried[] => {
    const before = assess(rows, order, today);
    if (before.closed) return [];
    if (before.problem) {
      skipped.push(order.poNumber);
      return [];
    }
    const hit = event.loss && (event.factoryId === null || event.factoryId === order.factoryId) ? kept(rows, order.factoryId, event.loss) : null;
    const own = share?.get(order.id);
    const output: Output | undefined = hit
      ? (date, stage) => {
          const i = index.get(date);
          return i === undefined || !hit.stages.includes(stage) ? 1 : (own?.[i] ?? hit.share);
        }
      : undefined;
    const after = assess(supposed, order, today, undefined, output);
    const { options, missingFreight } = buildOptions(supposed, order, after, today);
    const [was, now] = [before.projected.likely, after.projected.likely];
    const outcome = !after.missesVessel ? "kept" : before.missesVessel ? "already" : "lost";
    const cost = outcome === "kept" ? { kind: "none" as const } : costOf(options, missingFreight);
    return [{ order, before, after, options, outcome, later: was && now ? between(was, now) : null, room: now ? between(now, order.shipCutoff) : null, cost, working: workingOf(supposed, order, today, { event, hit, own, moves, before, after, cost, options }) }];
  });
  const lost = tried.filter((t) => t.outcome === "lost");
  const of = (kind: Cost["kind"]) => lost.filter((t) => t.cost.kind === kind);
  return {
    tried, skipped,
    total: lost.reduce((sum, t) => sum + (t.cost.kind === "priced" ? t.cost.amount : 0), 0),
    priced: of("priced").length, unpriced: of("unpriced").length, waiting: of("wait").length,
  };
}

/** One order's cheapest way out that does not wait for a later vessel. */
function costOf(options: Option[], missing: string[]): Cost {
  const ways = options.filter((o) => o.id !== "next_vessel" && o.status !== "not_possible");
  const priced = ways.filter((o) => o.addedCost !== null).sort((a, b) => a.addedCost! - b.addedCost!);
  if (priced.length) return { kind: "priced", option: priced[0], amount: priced[0].addedCost! };
  return ways.length ? { kind: "unpriced", missing: missing.length ? missing : ["what extra hours cost"] } : { kind: "wait" };
}

/** Where the result comes from, taken from the same run and never worked out again. */
function workingOf(rows: Rows, order: Order, today: string, { event, hit, own, moves, before, after, cost, options }: {
  event: Disruption; hit: ReturnType<typeof kept> | null; own?: Parts; moves: Map<string, { from: string; to: string }>; before: Health; after: Health; cost: Cost; options: Option[];
}): Line[] {
  const { loss, supplier } = event;
  const date = (d: string | null) => (d ? dayName(d) : "cannot be estimated");
  const factory = rows.factories.find((f) => f.id === order.factoryId)?.name ?? "The factory";
  const lines: Line[] = [];
  const input = [
    ...(hit && loss ? [`${factory} ${loss.kind === "closed" ? "closed" : loss.kind === "percent" ? `at ${loss.amount}% of normal output` : `with ${loss.amount} of ${sewingLines(rows, order.factoryId)} sewing lines stopped`} for ${days(loss.days)} from ${dayName(calendarOf(rows).nextWorkingDay(today))}`] : []),
    ...(supplier && supplier.days > 0 ? [`${rows.suppliers.find((s) => s.id === supplier.id)?.name ?? "The supplier"} ${days(supplier.days)} later than promised`] : []),
  ];
  lines.push({ label: "Supposed", text: input.length ? `${input.join("; ")}.` : "Nothing that touches this order." });
  lines.push({ label: "Before", text: `Projected finish ${date(before.projected.likely)}. Cut-off ${dayName(order.shipCutoff)}.` });

  const changed: string[] = [];
  if (hit) {
    const { rates, remaining } = before.input;
    const busy = hit.stages.filter((k) => remaining[k] > 0);
    const average = own ? averageOf(own) : hit.share;
    if (busy.length) changed.push(`${busy.map((k) => `${k} ${num(Math.round(rates[k]))} → ${num(Math.round(rates[k] * average))}`).join(", ")} pieces a day${own ? " on average while it is worked on" : ""}, for ${days(loss!.days)}`);
  }
  const mine = new Set(rows.materialRequirements.filter((m) => m.orderId === order.id).map((m) => m.id));
  for (const e of rows.materialEvents) {
    const move = mine.has(e.requirementId) && moves.get(e.id);
    if (!move) continue;
    const m = rows.materialRequirements.find((x) => x.id === e.requirementId)!;
    changed.push(`${m.item}${m.colour ? ` (${m.colour})` : ""} arrives ${dayName(move.to)}, not ${dayName(move.from)}`);
  }
  lines.push({ label: "Changed", text: changed.length ? `${changed.join("; ")}.` : "No input of this order changes." });
  const finish = after.projected.likely;
  lines.push({ label: "After", text: `Projected finish ${date(finish)}. ${!finish ? "" : finish > order.shipCutoff ? `The ${dayName(order.shipCutoff)} cut-off is missed.` : after.missesVessel ? "The part booked by sea cannot be packed in time." : `In time for the ${dayName(order.shipCutoff)} cut-off.`}`.trim() });
  if (cost.kind === "none") return lines;

  if (cost.kind === "priced") {
    const { option } = cost;
    const names = option.id === "overtime" ? ["regular_hours", "max_hours", "overtime_cost_per_line_hour"] : ["kg_per_piece", "air_rate_per_kg", "sea_rate_per_kg"];
    const used = inputsOf(rows, order).figures.filter((f) => names.includes(f.name));
    const by = [...new Set(used.map((f) => `${rows.personas.find((p) => p.id === f.enteredBy)?.name ?? "someone"}, ${dayName(f.enteredAt.slice(0, 10))}`))];
    lines.push({ label: "Cost", text: `${option.title}: ${option.formula} = ${usd(cost.amount)}.${by.length ? ` Rates entered by ${by.join("; ")}.` : ""}` });
    const below = belowAir(options, option);
    if (below) lines.push({ label: "Against air", text: `${usd(below.amount)} less than flying everything (${usd(below.air)}), ${Math.round(below.pct)}% less. Freight or overtime only.` });
    const open = rows.conditions && option.conditions.filter((k) => (current(rows.conditions.filter((c) => c.orderId === order.id)).find((c) => c.kind === k)?.state ?? "unknown") !== "confirmed");
    if (option.id === "overtime" && hit) lines.push({ label: "Assumes", text: "Extra hours can be worked while output is down, and reach the same reduced level." });
    if (open.length) lines.push({ label: "Still open", text: `${open.map((k) => CONDITION_LABELS[k]).join("; ")}.` });
  } else if (cost.kind === "unpriced") lines.push({ label: "Cost", text: `Not priced. Missing: ${cost.missing.join(", ")}.` });
  else lines.push({ label: "Cost", text: "Only a later vessel is left. What discount the buyer would ask is unknown." });
  if (options.some((o) => o.id === "next_vessel" && o.status !== "not_possible") && cost.kind !== "wait") lines.push({ label: "Or wait", text: "The next vessel adds no freight, but the discount the buyer would ask is unknown." });
  lines.push({ label: "Left out", text: "Storage, handling, bank charges and any discount." });
  return lines;
}

/* What to protect first. A simple rule, not an optimiser: whatever output is
   left goes to the order with the smallest buffer, then the next, each up to
   its normal day. It is checked on sample scenarios by the number of orders
   missed; it does not look for the lowest cost or the best schedule. */

/** Each order's part of the output left, day by day, when it goes down a list. */
export function shareDown(rows: Rows, list: { order: Order; health: Health }[], today: string, factoryId: string, loss: Loss): Map<string, Parts> {
  const { share } = kept(rows, factoryId, loss);
  const dates = datesOf(rows, today, loss.days);
  const { workingDaysThrough } = calendarOf(rows);
  /* An order's usual day is its sewing pace, and it needs as many days as it is projected to take. */
  const work = list.map(({ order, health }) => {
    const { remaining, rates, starts } = health.input;
    const busy = STAGE_KEYS.filter((k) => remaining[k] > 0);
    const finish = health.projected.likely;
    return { id: order.id, day: rates.sewing, from: busy.map((k) => starts[k]).sort()[0] ?? null, left: busy.length && finish ? Math.max(1, workingDaysThrough(today, finish)) : 0 };
  });
  const out = new Map(work.map((w) => [w.id, [] as Parts]));
  for (const date of dates) {
    const active = new Set(work.filter((w) => w.left > 1e-6 && w.from !== null && w.from <= date));
    let free = share * [...active].reduce((sum, w) => sum + w.day, 0);
    for (const w of work) {
      if (!active.has(w) || w.day <= 0) {
        out.get(w.id)!.push(null);
        continue;
      }
      const given = Math.min(w.day, free);
      free -= given;
      out.get(w.id)!.push(given / w.day);
      w.left -= given / w.day;
    }
  }
  return out;
}

/** Smallest buffer first. An order that misses already cannot be saved this way, so it waits. */
export function smallestBufferFirst(list: { order: Order; health: Health }[], today: string) {
  return list
    .map((x) => ({ ...x, buffer: bufferOf(x.health, x.order, today) }))
    .sort((a, b) => (a.buffer ?? Infinity) - (b.buffer ?? Infinity) || a.order.shipCutoff.localeCompare(b.order.shipCutoff) || a.order.poNumber.localeCompare(b.order.poNumber));
}

export type Protection = { equal: Trial; first: Trial; sequence: { order: Order; buffer: number | null; /** Average part of a normal day it keeps while it is worked on. */ part: number }[] };

/** Cutting every order alike against protecting the smallest buffer. Null when
    there is nothing to share out: no one factory, or all or none of its output left. */
export function protectFirst(rows: Rows, orders: Order[], today: string, event: Disruption): Protection | null {
  const { factoryId, loss } = event;
  if (!factoryId || !loss) return null;
  const { share } = kept(rows, factoryId, loss);
  if (share <= 0 || share >= 1) return null;
  const list = smallestBufferFirst(orders.filter((o) => o.factoryId === factoryId).map((order) => ({ order, health: assess(rows, order, today) })).filter(({ health }) => !health.closed && !health.problem), today);
  if (list.length < 2) return null;
  const mine = list.map((x) => x.order);
  /* A late supplier makes an order need the factory for longer, so its days are counted with that. */
  const late = event.supplier && new Map(tryDisruption(rows, mine, today, { ...event, loss: null }).tried.map((t) => [t.order.id, t.after]));
  const parts = shareDown(rows, list.map((x) => ({ ...x, health: late?.get(x.order.id) ?? x.health })), today, factoryId, loss);
  return {
    equal: tryDisruption(rows, mine, today, event),
    first: tryDisruption(rows, mine, today, event, parts),
    sequence: list.map(({ order, buffer }) => ({ order, buffer, part: averageOf(parts.get(order.id)!) })),
  };
}
