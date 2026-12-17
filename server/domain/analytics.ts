/* What six months of records say. Facts about the past and the booked weeks
   ahead: no predictions, and no ranking of lines, since styles differ. */
import type { Role } from "../../shared/enums.js";
import { addDays, calendarOf } from "./calendar.js";
import { loadOf, saturday } from "./capacity.js";
import { buyerLostVessel, type Side } from "./causes.js";
import { costRequestOf } from "./costRequest.js";
import type { DecisionEffect } from "./decision.js";
import { current } from "./history.js";
import { effectiveReports } from "./progress.js";
import type { Rows } from "./rows.js";
import { shippingOf } from "./shipping.js";

export const WEEKS_BACK = 26;
const WEEKS_AHEAD = 6;
const WEEKS_ROOM = 4;

export type LoadWeek = { start: string; load: number; when: "past" | "now" | "ahead" };
export type LineRecord = { id: string; name: string; days: number; perDay: number; ofPlan: number; low: number; high: number; rejects: number; stopped: number };
export type SupplierRecord = { id: string; name: string; deliveries: number; kept: number; lateBy: number; buyerChose: number };
export type LateOrder = { po: string; decided: string; plan: string; days: number | null; side: Side | null; cost: number; kg: number; asked: number | null; paid: number | null };
export type Analytics = {
  since: string;
  lines: number;
  weeks: LoadWeek[];
  /** Free line-days in the next weeks at normal hours, and what they could sew at the pace of these records, to the nearest thousand. */
  room: { weeks: number; lineDays: number; pieces: number | null };
  records: LineRecord[];
  stops: { reason: string; minutes: number }[];
  suppliers: SupplierRecord[];
  shipped: number;
  rescued: number;
  /** Null for the floor, which sees no money. */
  late: LateOrder[] | null;
};

const sum = (ns: number[]) => ns.reduce((a, b) => a + b, 0);
const at = (sorted: number[], share: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))];

/** `rows` is every record: how full a factory is and how its lines ran name no order.
    `mine` is what this person may see, for everything that does. */
export function analyticsOf(rows: Rows, mine: Rows, role: Role, factoryId: string, today: string): Analytics {
  const calendar = calendarOf(rows);
  const { isWorkingDay, workingDaysThrough } = calendar;
  const since = addDays(saturday(today), -7 * WEEKS_BACK);

  /* Past days count the lines that reported; days ahead count the work booked. */
  const lines = rows.lines.filter((l) => l.factoryId === factoryId && l.stage === "sewing");
  const names = new Set(lines.map((l) => l.id));
  const sewing = effectiveReports(rows.productionReports.filter((r) => r.stage === "sewing" && names.has(r.lineId) && r.reportDate >= since));
  const used = new Map<string, Set<string>>();
  for (const r of sewing) used.set(r.reportDate, (used.get(r.reportDate) ?? new Set()).add(r.lineId));
  const { booked } = loadOf(rows, factoryId, today);
  const load = (day: string) => (day < today ? (used.get(day)?.size ?? 0) : (booked[day] ?? 0));
  const daysOf = (start: string) => Array.from({ length: 7 }, (_, i) => addDays(start, i)).filter(isWorkingDay);
  const first = [...used.keys()].sort()[0];
  const weeks: LoadWeek[] = [];
  for (let i = -WEEKS_BACK; i <= WEEKS_AHEAD; i++) {
    const start = addDays(saturday(today), 7 * i);
    const days = daysOf(start);
    /* Weeks before the first report are unknown, not empty. */
    if (!lines.length || !days.length || (i < 0 && (!first || addDays(start, 6) < first))) continue;
    weeks.push({ start, load: sum(days.map(load)) / (days.length * lines.length), when: i < 0 ? "past" : i === 0 ? "now" : "ahead" });
  }
  const ahead = Array.from({ length: WEEKS_ROOM }, (_, i) => daysOf(addDays(saturday(today), 7 * (i + 1)))).flat();
  const lineDays = Math.floor(sum(ahead.map((day) => Math.max(0, lines.length - load(day)))));

  /* A line's output against its share of that order's plan, so styles can be compared. */
  const plan = new Map(rows.orderStages.filter((s) => s.stage === "sewing").map((s) => [s.orderId, s.dailyPlan]));
  const together = new Map<string, number>();
  for (const r of sewing) together.set(`${r.orderId} ${r.reportDate}`, (together.get(`${r.orderId} ${r.reportDate}`) ?? 0) + 1);
  const records = lines.flatMap((line) => {
    const its = sewing.filter((r) => r.lineId === line.id);
    if (!its.length) return [];
    const shares = its.map((r) => (r.good * together.get(`${r.orderId} ${r.reportDate}`)!) / Math.max(1, plan.get(r.orderId) ?? 1)).sort((a, b) => a - b);
    const good = sum(its.map((r) => r.good));
    const bad = sum(its.map((r) => r.reject ?? 0));
    return [{ id: line.id, name: line.name, days: its.length, perDay: Math.round(good / its.length), ofPlan: sum(shares) / shares.length, low: at(shares, 0.1), high: at(shares, 0.9), rejects: good + bad ? bad / (good + bad) : 0, stopped: sum(its.map((r) => r.downtimeMin ?? 0)) }];
  });
  const minutes = new Map<string, number>();
  for (const r of sewing) if (r.downtimeMin) minutes.set(r.note || "No reason given", (minutes.get(r.note || "No reason given") ?? 0) + r.downtimeMin);
  const stops = [...minutes].map(([reason, m]) => ({ reason, minutes: m })).sort((a, b) => b.minutes - a.minutes);

  /* A promise is kept when everything was in by the first date given. */
  const suppliers = mine.suppliers.flatMap((s) => {
    const record = { id: s.id, name: s.name, deliveries: 0, kept: 0, lateBy: 0, buyerChose: 0 };
    let late = 0;
    for (const req of mine.materialRequirements.filter((m) => m.supplierId === s.id)) {
      const events = mine.materialEvents.filter((e) => e.requirementId === req.id);
      const first = events.filter((e) => e.kind === "commitment" && !e.supersedesId).map((e) => e.date).sort().at(-1);
      const receipts = current(events).filter((e) => e.kind === "receipt" && e.qty > 0);
      const last = receipts.map((e) => e.date).sort().at(-1);
      const open = current(events).some((e) => e.kind === "commitment" && e.date > today);
      if (!first || !last || open || last < since || (req.requiredQty != null && sum(receipts.map((e) => e.qty)) < req.requiredQty)) continue;
      record.deliveries += 1;
      if (req.chosenBy === "buyer") record.buyerChose += 1;
      if (last <= first) record.kept += 1;
      else late += workingDaysThrough(first, last) - 1;
    }
    if (!record.deliveries) return [];
    const missed = record.deliveries - record.kept;
    return [{ ...record, lateBy: missed ? late / missed : 0 }];
  });

  const closed = mine.orders.filter((o) => {
    const s = shippingOf(mine, o);
    return s.closed && (s.last ?? "") >= since;
  });
  const plans = mine.actions.filter((a) => a.kind === "option" && (a.status === "approved" || a.status === "executed") && (a.decidedAt ?? "").slice(0, 10) >= since);
  const ids = new Set(plans.map((a) => a.orderId));
  const late = plans.flatMap((a): LateOrder[] => {
    const { inputs, causes } = a.effect as DecisionEffect;
    const order = mine.orders.find((o) => o.id === a.orderId);
    if (!order) return [];
    const weight = Number(inputs.figures.find((f) => f.startsWith("kg_per_piece:="))?.split("=")[1] ?? 0);
    const { request, reply } = costRequestOf(mine, a.id!);
    const amount = (x: typeof request) => (x ? (x.effect as { amount: number }).amount : null);
    return [{
      po: order.poNumber, decided: a.decidedAt!.slice(0, 10), plan: inputs.title, days: causes?.days ?? null, side: causes ? (buyerLostVessel(causes) ? "buyer" : "factory") : null,
      cost: inputs.addedCost ?? 0, kg: weight * sum(inputs.departures.filter((d) => d.how.startsWith("Air")).map((d) => d.qty)), asked: request?.status === "approved" ? amount(request) : null, paid: amount(reply),
    }];
  }).sort((a, b) => b.decided.localeCompare(a.decided));

  return { since, lines: lines.length, weeks, room: { weeks: WEEKS_ROOM, lineDays, pieces: sewing.length ? Math.round((lineDays * sum(sewing.map((r) => r.good))) / sewing.length / 1000) * 1000 : null }, records, stops, suppliers, shipped: closed.length, rescued: closed.filter((o) => ids.has(o.id)).length, late: role === "operator" ? null : late };
}
