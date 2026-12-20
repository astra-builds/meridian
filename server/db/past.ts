/* Six months of finished sample orders, so the Analytics screen has something to
   read. Invented, like the rest of the sample, but the daily swings are not
   arbitrary: output against plan is drawn from the spread of 691 real sewing-team
   days in "Productivity Prediction of Garment Employees" (a Bangladeshi factory,
   2015; UCI Machine Learning Repository, doi.org/10.24432/C51S6D, CC BY 4.0).
   Its own random numbers, so the orders in hand do not move. */
import { makeCalendar } from "../domain/calendar.js";
import type { Causes } from "../domain/causes.js";
import { costRequestText } from "../domain/costRequest.js";
import { dayName, num } from "../domain/format.js";
import type { Rows } from "../domain/rows.js";
import type { DOWNTIME_REASONS } from "../../shared/enums.js";
import { rng } from "./random.js";

const FIRST = "2026-06-20";
/** Sewing of the last past order is over before the orders in hand begin. */
const LAST = "2026-12-08";

/* Output ÷ target at these points of the real spread (the one typing error above 7 left out). */
const SPREAD: [number, number][] = [[0, 0.334], [0.02, 0.504], [0.05, 0.646], [0.1, 0.817], [0.15, 1], [0.5, 1.001], [0.75, 1.063], [0.9, 1.143], [0.98, 1.251], [1, 1.3]];
/* In the same records a day with a style change reached 0.93 of target, against 1.02. */
const CHANGE_DAY = 0.91;
const ratioAt = (u: number) => {
  const i = Math.max(1, SPREAD.findIndex(([p]) => p >= u));
  const [[p0, r0], [p1, r1]] = [SPREAD[i - 1], SPREAD[i]];
  return r0 + ((u - p0) / (p1 - p0)) * (r1 - r0);
};

const STYLES: [string, number, number][] = [["Polo", 900, 0.3], ["Chino", 620, 0.5], ["Hoodie", 560, 0.6], ["Oxford shirt", 700, 0.3], ["Denim jacket", 420, 0.9], ["Crew sweatshirt", 640, 0.5], ["Cargo trouser", 520, 0.6], ["Linen shirt", 720, 0.3], ["Rib tee", 1150, 0.2], ["Quilted vest", 460, 0.7]];
const BUYERS = ["northgate", "halden", "mareno", "solstice"];
const FACTORIES: [string, string][] = [["dhk3", "jahid"], ["gzp1", "sumi"], ["ctg2", "tanvir"], ["nar4", "rumana"]];
/** How often a supplier keeps its first date. */
const KEEPS: Record<string, number> = { alba: 0.62, sahin: 0.86, kumo: 0.93 };
/** Working days between one order and the next on the same lines: summer is quiet, autumn is not. */
const GAP: Record<string, number> = { "06": 2, "07": 9, "08": 7, "09": 1, "10": 0, "11": 2, "12": 0 };
const AIR = 4.5;
const SEA = 0.5;

type Reason = (typeof DOWNTIME_REASONS)[number];
const STOPS: [number, Reason][] = [[0.38, "Waiting for fabric or trims"], [0.62, "Machine breakdown"], [0.78, "Power or gas cut"], [0.92, "Too few workers"], [1, "Quality problem"]];

export function withPast(rows: Rows): Rows {
  const random = rng(1971);
  const calendar = makeCalendar(rows.holidays.map((h) => h.date));
  const { addWorkingDays: add, nextWorkingDay } = calendar;
  const at = (date: string, time = "18:00") => `${date}T${time}:00+06:00`;
  const out: Rows = { ...rows };
  for (const key of ["orders", "orderStages", "productionReports", "materialRequirements", "materialEvents", "figures", "shipments", "departures", "events", "actions"] as const) (out[key] as unknown[]) = [...rows[key]];

  /* Each factory runs two groups of lines, one order after another. */
  const starts = FACTORIES.flatMap(([factory, operator], f) => [0, 4].map((first) => ({ factory, operator, first, f })));
  const jobs: { factory: string; operator: string; first: number; start: string }[] = [];
  for (const { first, f, ...who } of starts) {
    let start = add(FIRST, f * 2 + first);
    for (;;) {
      const length = 13 + Math.floor(random() * 5);
      if (add(start, length) > LAST) break;
      jobs.push({ ...who, first, start: `${start}|${length}` });
      start = add(start, length + 1 + Math.floor((GAP[start.slice(5, 7)] ?? 0) * (0.6 + random() * 0.8)));
    }
  }
  jobs.sort((a, b) => a.start.localeCompare(b.start) || a.factory.localeCompare(b.factory) || a.first - b.first);

  jobs.forEach(({ factory, operator, first, start: both }, n) => {
    const [start, length] = [both.split("|")[0], Number(both.split("|")[1])];
    const [style, pace, kg] = STYLES[(n * 7 + first) % STYLES.length];
    const id = `po-${1100 + n * 3}`;
    const po = id.toUpperCase();
    const merchandiserId = n % 3 === 2 ? "rafi" : "nadia";
    const buyerId = BUYERS[(n * 3 + first / 4) % 4];
    const buyer = rows.buyers.find((b) => b.id === buyerId)!.name;
    const lines = [1, 2, 3, 4].slice(0, n % 5 === 4 ? 3 : 4).map((k) => `${factory}-L${first + k}`);
    const days = Array.from({ length }, (_, d) => add(start, d));

    /* Sewing: one report a line a day. */
    const made = days.flatMap((date, d) => lines.map((lineId) => {
      const weak = lineId === "dhk3-L7" ? 1.7 : 0.75 + ((Number(lineId.at(-1)) * 37 + factory.charCodeAt(0)) % 7) / 10;
      const ratio = ratioAt(random() ** weak) * (d === 0 ? CHANGE_DAY : 1);
      const low = ratio < 0.9;
      const roll = random();
      const reason: Reason | null = d === 0 ? "Style change" : low ? STOPS.find(([p]) => roll <= p)![1] : null;
      return { date, lineId, good: Math.round(pace * ratio), reject: Math.round(pace * ratio * (0.008 + random() * (low ? 0.05 : 0.022))), downtimeMin: reason ? Math.max(30, Math.round(((1 - ratio) * 480 * 0.8) / 10) * 10) : 0, note: reason };
    }));
    const sum = made.reduce((t, r) => t + r.good, 0);
    const qty = Math.floor(sum / 100) * 100;
    made[made.length - 1].good -= sum - qty;

    const sewn = days[length - 1];
    const left = add(sewn, 3);
    const cutFrom = add(start, -3);
    const report = (stage: "cutting" | "sewing" | "finishing" | "packing", lineId: string, date: string, good: number, more: object = {}) =>
      out.productionReports.push({ id: `rep-${id}-${stage}-${lineId}-${date}`, orderId: id, stage, lineId, reportDate: date, good, reportedBy: operator, reportedAt: at(date), ...more });
    for (const { date, lineId, good, ...more } of made) report("sewing", lineId, date, good, more);
    /* The other stages are kept short: four entries each. */
    const spread = (stage: "cutting" | "finishing" | "packing", from: string, to: string) => {
      const span = calendar.workingDaysThrough(from, to) - 1;
      [0, 1, 2, 3].forEach((k) => report(stage, `${factory}-${stage}`, add(from, Math.round((span * k) / 3)), k < 3 ? Math.floor(qty / 4) : qty - 3 * Math.floor(qty / 4)));
    };
    spread("cutting", cutFrom, add(sewn, -2));
    spread("finishing", add(start, 2), add(sewn, 1));
    spread("packing", add(start, 4), left);

    /* Every sixth order was late enough to need a way out. */
    const rescue = n % 6 === 4;
    const turn = Math.floor(n / 6);
    const side = turn % 3 === 2 ? ("factory" as const) : ("buyer" as const);
    const lateDays = rescue ? 3 + (n % 4) : 0;
    const agreed = add(left, -lateDays);
    const cutoff = rescue ? add(agreed, 1) : nextWorkingDay(add(left, 1));
    const etd = add(cutoff, 2);
    out.orders.push({ id, poNumber: po, buyerId, merchandiserId, factoryId: factory, style, qty, exFactoryDate: left, shipCutoff: rescue ? left : cutoff });
    const daily = { cutting: Math.ceil(qty / length), sewing: pace * lines.length, finishing: Math.ceil(qty / length), packing: Math.ceil(qty / length) };
    for (const [stage, from, to] of [["cutting", cutFrom, add(sewn, -2)], ["sewing", start, sewn], ["finishing", add(start, 2), add(sewn, 1)], ["packing", add(start, 4), left]] as const) out.orderStages.push({ orderId: id, stage, targetQty: qty, plannedStart: from, plannedEnd: to, dailyPlan: daily[stage] });

    /* Materials: the first promise, a later one if it moved, and what arrived. */
    const material = (key: string, item: string, unit: string, required: number, supplierId: string, chosenBy: "buyer" | "factory", needBy: string, moved: number) => {
      const req = `mat-${id}-${key}`;
      out.materialRequirements.push({ id: req, orderId: id, item, colour: null, unit, requiredQty: required, neededFor: key === "trims" ? "sewing" : "cutting", needBy, supplierId, chosenBy });
      const firstDate = moved ? add(needBy, -1 - (rescue && key === "fabric" ? 0 : moved)) : add(needBy, -1);
      const arrived = add(firstDate, moved);
      const base = { requirementId: req, qty: required, state: "confirmed" as const };
      out.materialEvents.push({ ...base, id: `${req}-eta`, kind: "commitment", date: firstDate, sourceType: "purchase_order", actorId: merchandiserId, recordedAt: at(add(firstDate, -18), "15:00") });
      if (moved) out.materialEvents.push({ ...base, id: `${req}-eta2`, kind: "commitment", date: arrived, sourceType: "phone", actorId: merchandiserId, recordedAt: at(add(firstDate, -1), "11:20"), supersedesId: `${req}-eta` });
      out.materialEvents.push({ ...base, id: `${req}-in`, kind: "receipt", date: arrived, sourceType: "store", actorId: operator, recordedAt: at(arrived, "11:00") });
      return { firstDate, arrived, live: `${req}-eta2` };
    };
    const slips = (supplier: string) => (random() > KEEPS[supplier] ? 1 + Math.floor(random() * 4) : 0);
    const mill = rescue || n % 2 ? "alba" : "sahin";
    const fabric = material("fabric", "Main fabric", "m", Math.round(qty * 1.5), mill, rescue ? side : mill === "alba" && n % 4 === 1 ? "buyer" : "factory", cutFrom, rescue ? lateDays : slips(mill));
    material("trims", "Buttons and labels", "sets", qty, "kumo", "factory", start, slips("kumo"));

    /* How it left. */
    const flown = rescue ? (turn === 5 ? qty : Math.round((qty * (0.12 + random() * 0.12)) / 100) * 100) : 0;
    const bySea = qty - flown;
    const leave = (key: string, pieces: number, mode: "sea" | "air", date: string, final: boolean) => out.departures.push({ id: `dep-${id}-${key}`, orderId: id, qty: pieces, mode, date, final, note: null, recordedBy: merchandiserId, recordedAt: at(date, "17:00"), supersedesId: null });
    if (bySea) leave("sea", bySea, "sea", rescue ? cutoff : left, !flown);
    if (flown) leave("air", flown, "air", left, true);
    out.shipments.push({ id: `shp-${id}`, orderId: id, mode: rescue && !bySea ? "air" : "sea", restQty: rescue && bySea ? flown : null, restBy: rescue && bySea ? left : null, route: "CGP → HAM", vessel: `Sailing ${etd}`, bookingCutoff: cutoff, etd });
    const event = (key: string, type: string, summary: string, sourceType: string, sourceId: string, actorId: string, occurredAt: string) => out.events.push({ id: `evt-${id}-${key}`, orderId: id, type, summary, sourceType, sourceId, actorId, occurredAt });
    event("left", "departure", `${num(flown || qty)} pieces left by ${flown ? "air" : "sea"} on ${dayName(left)}. Order complete`, "departure", `dep-${id}-${flown ? "air" : "sea"}`, merchandiserId, at(left, "17:00"));
    if (!rescue) return;

    /* The late ones: what was decided, why, and who was asked to pay. */
    const supplier = rows.suppliers.find((s) => s.id === mill)!.name;
    const decidedOn = add(fabric.firstDate, 1);
    const addedCost = Math.round(flown * kg * (AIR - SEA));
    const title = bySea ? "Split the shipment" : "Air everything";
    for (const [name, value] of [["kg_per_piece", kg], ["air_rate_per_kg", AIR], ["sea_rate_per_kg", SEA]] as const) out.figures.push({ id: `fig-${id}-${name}`, orderId: id, name, colour: "", value, enteredBy: merchandiserId, enteredAt: at(decidedOn, "10:00") });
    const causes: Causes = {
      days: lateDays, likely: left, agreed, cutoff, missesVessel: true, other: 0, shared: 0, oursAlone: side === "factory",
      causes: [{ key: `${side}:${mill}`, side, title: `${supplier} changed its date`, days: lateDays, range: { low: lateDays, high: lateDays }, facts: [{ text: `Main fabric moved from ${dayName(fabric.firstDate)} to ${dayName(fabric.arrived)}.`, source: `Change recorded 11:20 on ${dayName(add(fabric.firstDate, -1))}`, evidence: { type: "material_event", id: fabric.live } }] }],
      withoutBuyer: side === "buyer" ? { likely: agreed, days: 0, makesVessel: true } : null,
    };
    const departures = [...(bySea ? [{ qty: bySea, how: "Sea, booked vessel", date: etd }] : []), { qty: flown, how: "Air, when packed", date: left }];
    const inputs = {
      option: bySea ? ("split" as const) : ("air" as const), title, buyer: bySea ? ("buyer_agrees_split" as const) : ("buyer_agrees_later" as const), order: [buyerId, style, agreed].join(" · "), departures,
      late: { days: lateDays, since: agreed, sailing: false }, addedCost, projected: left, figures: [`air_rate_per_kg:=${AIR}`, `kg_per_piece:=${kg}`, `sea_rate_per_kg:=${SEA}`], conditions: [], confirmations: [],
    };
    const decision = `act-${id}-plan`;
    out.actions.push({ id: decision, orderId: id, kind: "option", title, body: "to_propose", effect: { inputs, causes }, status: "executed", requiredRole: "manager", createdBy: "manager", decidedBy: "manager", decidedAt: at(decidedOn, "12:00"), executedAt: at(add(decidedOn, 1), "12:00") });
    event("plan", "decision", `${title} approved`, "action", decision, "manager", at(decidedOn, "12:00"));
    /* Some buyers were asked to share it. Some were never asked. */
    const answer = [0.5, null, 0, 1][turn % 4];
    if (side !== "buyer" || answer === null) return;
    const request = `act-${id}-ask`;
    const body = costRequestText({ order: { poNumber: po, style }, buyer, sender: rows.personas.find((p) => p.id === merchandiserId)!.name, inputs, causes, approvals: [], amount: addedCost });
    const agreedTo = Math.round(addedCost * answer);
    const askedOn = add(decidedOn, 2);
    out.actions.push(
      { id: request, orderId: id, kind: "cost_request", title: "Request to share the cost", body, effect: { decisionId: decision, amount: addedCost }, status: "approved", requiredRole: "manager", createdBy: merchandiserId, decidedBy: "manager", decidedAt: at(askedOn, "12:00") },
      { id: `act-${id}-reply`, orderId: id, kind: "cost_reply", title: "Buyer's answer on the cost", body: agreedTo ? "Agreed, on the next invoice" : "Refused", effect: { requestId: request, amount: agreedTo }, status: "executed", requiredRole: "merchandiser", createdBy: merchandiserId, decidedBy: merchandiserId, decidedAt: at(add(askedOn, 3), "12:00") },
    );
  });
  return out;
}
