/* One order's computed picture: progress, materials, projection and risks.
   Nothing here is stored or typed; it is all derived from the records. */
import { STAGE_KEYS, type RiskRule, type Severity, type StageKey } from "../../shared/enums.js";
import { calendarOf } from "./calendar.js";
import { dayName, num } from "./format.js";
import { current } from "./history.js";
import { couldBeMade, coverage, requiredQty } from "./materials.js";
import { effectiveReports, stageProgress } from "./progress.js";
import { latestArrival, madeThrough, projectFinish, type Output, type ProjectionInput } from "./projection.js";
import type { Rows } from "./rows.js";
import { shippingOf } from "./shipping.js";

export type Evidence = { type: "production_report" | "material_event" | "requirement" | "projection"; id: string };
export type Reason = { text: string; source: string; evidence: Evidence };
export type Risk = { rule: RiskRule; title: string; reasons: Reason[]; owner: "manager" | "merchandiser" | "operator" };
export type Order = Rows["orders"][number];

const sum = (ns: number[]) => ns.reduce((a, b) => a + b, 0);
const mean = (ns: number[]) => sum(ns) / ns.length;
export const BEHIND_LIMIT = 0.1;

export function materialsOf(rows: Rows, order: Order) {
  const figures = current(rows.figures.filter((f) => f.orderId === order.id));
  return rows.materialRequirements
    .filter((r) => r.orderId === order.id)
    .map((req) => {
      const pieces = rows.orderColours.find((c) => c.orderId === order.id && c.colour === req.colour)?.qty;
      const perPiece = figures.find((f) => f.name === "fabric_per_piece" && f.colour === req.colour)?.value;
      const required = requiredQty(req.requiredQty ?? null, pieces, perPiece);
      const events = rows.materialEvents.filter((e) => e.requirementId === req.id);
      const cover = coverage(required, req.needBy, events.map((e) => ({ ...e, date: e.date })));
      const promises = current(events).filter((e) => e.kind === "commitment" && e.state === "confirmed").sort((a, b) => a.date.localeCompare(b.date));
      const outstanding = Math.max(0, required - cover.received);
      /* The date by which promises cover what is still missing. */
      let covered = 0;
      const coveredBy = outstanding === 0 ? null : (promises.find((e) => (covered += e.qty) >= outstanding)?.date ?? null);
      /* Only the main fabric limits pieces this way; a trim in the same colour has its own quantity. */
      const canMake = req.requiredQty == null && pieces !== undefined && perPiece ? couldBeMade(cover.received, perPiece, pieces) : null;
      return { ...req, neededFor: req.neededFor ?? "cutting", required, ...cover, outstanding, coveredBy, promises, events, pieces, canMake };
    });
}
/** When the rest of a material must be in for the order to make its booking. */
export type ArriveBy = { date: string | null; cutoff: string };
export type Material = ReturnType<typeof materialsOf>[number] & { arriveBy?: ArriveBy };
export const arriveByText = ({ date, cutoff }: ArriveBy) =>
  date ? `Must arrive by ${dayName(date)} to make the ${dayName(cutoff)} cut-off (estimated).` : `Even arriving today, it would miss the ${dayName(cutoff)} cut-off (estimated).`;

export type RateOverrides = Partial<Record<StageKey, number>>;

function calculate(rows: Rows, order: Order, today: string, rateOverrides?: RateOverrides, output?: Output) {
  const calendar = calendarOf(rows);
  const { addWorkingDays, workingDaysThrough } = calendar;
  const { shipped, closed } = shippingOf(rows, order);
  const shipment = rows.shipments.find((x) => x.orderId === order.id);
  const reports = effectiveReports(rows.productionReports.filter((r) => r.orderId === order.id));
  const plan = rows.orderStages.filter((x) => x.orderId === order.id);
  const stages = stageProgress(plan, reports);
  const materials = materialsOf(rows, order);
  const yesterday = addWorkingDays(today, -1);

  const perStage = <T,>(f: (stage: StageKey) => T) => Object.fromEntries(STAGE_KEYS.map((k) => [k, f(k)])) as Record<StageKey, T>;
  /** Output of the last three reported days, newest first. */
  const recent = (stage: StageKey) => {
    const byDay = new Map<string, number>();
    for (const r of reports.filter((x) => x.stage === stage)) byDay.set(r.reportDate, (byDay.get(r.reportDate) ?? 0) + r.good);
    return [...byDay.entries()].sort((a, b) => b[0].localeCompare(a[0])).slice(0, 3).map(([, q]) => q);
  };
  const planOf = (stage: StageKey) => plan.find((x) => x.stage === stage)!;
  /* Days that made nothing pull the pace down. If nothing was made at all there is no pace to go by, so the plan stands in and says so. */
  const sewn = recent("sewing").length ? mean(recent("sewing")) : 0;
  const rates = perStage((k) => rateOverrides?.[k] ?? (k === "sewing" && sewn ? sewn : planOf(k).dailyPlan));
  const remaining = perStage((k) => Math.max(0, order.qty - stages.find((x) => x.stage === k)!.good));

  /* Material in hand limits how many pieces each stage can do in total. */
  const allowed = perStage((stage) => {
    const needed = materials.filter((m) => m.neededFor === stage);
    const colours = needed.filter((m) => m.canMake !== null);
    const limits = needed.filter((m) => m.canMake === null).map((m) => (m.required > 0 ? Math.floor((order.qty * Math.min(m.required, m.received)) / m.required) : order.qty));
    if (colours.length) limits.push(sum(colours.map((m) => m.canMake!)));
    return Math.min(order.qty, ...limits);
  });
  const waiting = materials.filter((m) => m.outstanding > 0);
  const holds = perStage((stage) => {
    const late = waiting.filter((m) => m.neededFor === stage);
    return { now: Math.max(0, allowed[stage] - (order.qty - remaining[stage])), eta: late.some((m) => !m.coveredBy) ? null : (late.map((m) => m.coveredBy!).sort().at(-1) ?? today) };
  });
  const fabricPieces = allowed.cutting;

  /* Work that has not begun is not assumed to start before its planned date. */
  const starts = perStage((k) => (remaining[k] === order.qty && planOf(k).plannedStart > today ? planOf(k).plannedStart : today));

  const input: ProjectionInput = { calendar, today, starts, remaining, rates, holds, ...(output && { output }) };
  /* Once everything is packed the date is a fact: the last packing report. */
  const packedOn = remaining.packing === 0 ? reports.filter((r) => r.stage === "packing").map((r) => r.reportDate).sort().at(-1) : undefined;
  const likely = packedOn ?? projectFinish(input);
  const dated: Material[] = materials.map((m) => {
    const stage = m.neededFor;
    const others = waiting.filter((o) => o.id !== m.id && o.neededFor === stage);
    /* Nothing to say when it is all in, the stage can finish on what is here, or
       something else it waits for has no date. */
    if (closed || m.outstanding <= 0 || remaining[stage] <= holds[stage].now || others.some((o) => !o.coveredBy)) return m;
    const last = others.map((o) => o.coveredBy!).sort().at(-1) ?? null;
    return { ...m, arriveBy: { date: latestArrival(input, stage, last, order.shipCutoff), cutoff: order.shipCutoff } };
  });
  const best = packedOn ?? projectFinish({ ...input, rates: perStage((k) => rates[k] * 1.05), inspectionDays: 0 });
  const worstRates = perStage((k) => rateOverrides?.[k] ?? (k === "sewing" && sewn ? Math.min(sewn, ...recent(k).filter((q) => q > 0)) : rates[k]));
  const worst = packedOn ?? projectFinish({ ...input, rates: worstRates, inspectionDays: 2 });

  const risks: Risk[] = [];
  const short = dated.filter((m) => m.shortByNeedBy > 0);
  if (short.length) {
    risks.push({
      rule: "MATERIAL_SHORTFALL",
      title: "Material will not be in by the date it is needed",
      owner: "merchandiser",
      reasons: short.map((m) => {
        const last = m.promises.at(-1);
        const name = `${m.item}${m.colour ? ` (${m.colour})` : ""}`;
        return {
          text: `${name}: ${num(m.shortByNeedBy)} ${m.unit} short on ${dayName(m.needBy)}. ${last ? `Now promised for ${dayName(last.date)}.` : "Nothing is promised."}${m.arriveBy ? ` ${arriveByText(m.arriveBy)}` : ""}`,
          source: last ? `Supplier promise, recorded ${last.recordedAt.slice(11, 16)} on ${dayName(last.recordedAt.slice(0, 10))}` : "Material requirement",
          evidence: last ? { type: "material_event", id: last.id } : { type: "requirement", id: m.id },
        };
      }),
    });
  }

  const behind = stages.flatMap((st) => {
    const p = planOf(st.stage);
    const planned = p.plannedStart > yesterday ? 0 : Math.min(p.targetQty, p.dailyPlan * workingDaysThrough(p.plannedStart, yesterday));
    if (!planned || st.good >= planned * (1 - BEHIND_LIMIT) || st.good >= p.targetQty) return [];
    const last = reports.filter((r) => r.stage === st.stage).sort((a, b) => b.reportDate.localeCompare(a.reportDate));
    const lastDay = last.filter((r) => r.reportDate === last[0]?.reportDate);
    /* With several lines, name the one furthest behind its share. */
    const share = p.dailyPlan / Math.max(1, lastDay.length);
    const slow = [...lastDay].sort((a, b) => a.good - b.good)[0];
    const line = lastDay.length > 1 && slow && slow.good < share * 0.9 ? ` ${rows.lines.find((l) => l.id === slow.lineId)?.name} made ${num(slow.good)} of ${num(Math.round(share))} on ${dayName(slow.reportDate)}.` : "";
    return [{
      text: `${st.stage[0].toUpperCase()}${st.stage.slice(1)} is ${Math.round((1 - st.good / planned) * 100)}% behind plan: ${num(st.good)} of ${num(planned)} planned by ${dayName(yesterday)}.${line}`,
      source: slow ? `Floor report ${slow.reportedAt.slice(11, 16)} on ${dayName(slow.reportedAt.slice(0, 10))}` : "Production plan",
      evidence: { type: "production_report" as const, id: slow?.id ?? "" },
    }];
  });
  if (behind.length) risks.push({ rule: "BEHIND_PLAN", title: "Production is behind plan", owner: "operator", reasons: behind });

  const stale = stages.flatMap((st) => {
    const last = reports.filter((r) => r.stage === st.stage).map((r) => r.reportDate).sort().at(-1);
    if (st.good <= 0 || st.good >= st.target || !last || last >= yesterday) return [];
    const newest = reports.filter((r) => r.stage === st.stage && r.reportDate === last)[0];
    return [{ text: `No ${st.stage} report since ${dayName(last)}.`, source: "Floor reports", evidence: { type: "production_report" as const, id: newest.id } }];
  });
  if (stale.length) risks.push({ rule: "STALE_REPORT", title: "A floor report is overdue", owner: "operator", reasons: stale });

  const slipDays = likely && likely > order.exFactoryDate ? workingDaysThrough(order.exFactoryDate, likely) - 1 : 0;
  /* With part of the order booked to fly, the rest of it still has the vessel to make. */
  const byVessel = shipment?.restQty ? order.qty - shipment.restQty : 0;
  const packed = stages.find((x) => x.stage === "packing")!.good;
  const packable = (cutoff: string) => Math.min(order.qty, packed + madeThrough(input, "packing", cutoff));
  const firstLate = byVessel > shipped && packable(shipment!.bookingCutoff) < byVessel;
  const flies = shipment?.mode === "air" || !!shipment?.restQty;
  const missesVessel = !likely || likely > order.shipCutoff || firstLate;
  if (firstLate) {
    risks.push({
      rule: "DELIVERY_SLIP",
      title: "The part booked by sea will miss its vessel",
      owner: "manager",
      reasons: [{ text: `${num(byVessel)} pieces are booked for the vessel closing ${dayName(shipment!.bookingCutoff)}, but packing can reach only ${num(packable(shipment!.bookingCutoff))}.`, source: "Estimated from the packing rate", evidence: { type: "projection", id: order.id } }],
    });
  }
  if (!likely || slipDays > 0) {
    risks.push({
      rule: "DELIVERY_SLIP",
      title: missesVessel ? (flies ? "The booked flight will be missed" : "The booked vessel will be missed") : "Ex-factory date will slip",
      owner: "manager",
      reasons: [{
        text: likely
          ? `Projected ex-factory ${dayName(likely)}, ${slipDays} working ${slipDays === 1 ? "day" : "days"} after the agreed ${dayName(order.exFactoryDate)}.${missesVessel ? ` ${flies ? "The flight is booked for" : "The vessel cut-off is"} ${dayName(order.shipCutoff)}.` : ""}`
          : STAGE_KEYS.every((k) => holds[k].eta) ? "No date can be projected: at the current pace this would take years." : "No date can be projected: nothing covers the missing material.",
        source: "Estimated from stage rates and material dates",
        evidence: { type: "projection", id: order.id },
      }],
    });
  }

  const severity: Severity = closed ? "on_track" : missesVessel ? "at_risk" : risks.length ? "watch" : "on_track";
  const others = STAGE_KEYS.filter((k) => k !== "sewing");
  const simulated = others.filter((k) => rateOverrides?.[k] !== undefined);
  const planned = others.filter((k) => rateOverrides?.[k] === undefined);
  const sentence = (stages: StageKey[]) => {
    const list = stages.length > 1 ? `${stages.slice(0, -1).join(", ")} and ${stages.at(-1)}` : stages[0];
    return `${list[0].toUpperCase()}${list.slice(1)} ${stages.length === 1 ? "runs" : "run"}`;
  };
  const assumptions = [
    rateOverrides?.sewing !== undefined
      ? `Sewing runs at simulated ${num(Math.round(rates.sewing))} a day.`
      : recent("sewing").length && !sewn
        ? `Sewing made nothing on its last reported days, so its planned ${num(rates.sewing)} a day is used.`
      : recent("sewing").length
        ? `Sewing keeps its last three days' average, ${num(Math.round(rates.sewing))} a day.`
        : `Sewing runs at its planned ${num(rates.sewing)} a day.`,
    ...(simulated.length ? [`Simulated pace: ${simulated.map((k) => `${k} ${num(Math.round(rates[k]))}`).join(", ")} a day.`] : []),
    ...(planned.length ? [`${sentence(planned)} at ${planned.length === 1 ? "its planned daily rate" : "their planned daily rates"}.`] : []),
    ...(STAGE_KEYS.some((k) => starts[k] > today) ? ["A stage that has not begun starts on its planned date."] : []),
    ...(waiting.length && waiting.every((m) => m.coveredBy) ? [`Missing material arrives ${dayName(waiting.map((m) => m.coveredBy!).sort().at(-1)!)} and passes inspection the next working day.`] : []),
    daysOff(rows, today, likely ?? order.shipCutoff),
  ];
  /* A finished order has nothing left to be late. */
  if (closed) risks.length = 0;
  return { stages, materials: dated, risks, severity, slipDays: closed ? 0 : slipDays, missesVessel: !closed && missesVessel, firstLate: !closed && firstLate, shipped, closed, projected: { likely, best, worst }, input, assumptions, fabricPieces, problem: null as string | null };
}
export type Health = ReturnType<typeof calculate>;

function daysOff(rows: Rows, from: string, to: string) {
  const dates = rows.holidays.map((h) => h.date).filter((d) => d >= from && d <= to).sort();
  return dates.length ? `Fridays and ${dates.map((d) => dayName(d)).join(", ")} are off.` : "Fridays are off.";
}

/** An order that cannot be calculated is shown as such, never as on track (invariant 12). */
export function assess(rows: Rows, order: Order, today: string, rateOverrides?: RateOverrides, output?: Output): Health {
  try {
    return calculate(rows, order, today, rateOverrides, output);
  } catch (error) {
    const problem = `This order cannot be calculated. ${(error as Error).message}`;
    const none = { now: 0, eta: null };
    const zero = { cutting: 0, sewing: 0, finishing: 0, packing: 0 };
    return {
      stages: stageProgress(rows.orderStages.filter((x) => x.orderId === order.id), rows.productionReports.filter((r) => r.orderId === order.id)),
      materials: [],
      risks: [{ rule: "DELIVERY_SLIP", title: "Cannot be calculated", owner: "merchandiser", reasons: [{ text: problem, source: "Calculation", evidence: { type: "projection", id: order.id } }] }],
      severity: "at_risk",
      slipDays: 0,
      missesVessel: false,
      firstLate: false,
      shipped: 0,
      closed: false,
      projected: { likely: null, best: null, worst: null },
      input: { calendar: calendarOf(rows), today, starts: { cutting: today, sewing: today, finishing: today, packing: today }, remaining: zero, rates: zero, holds: { cutting: none, sewing: none, finishing: none, packing: none } },
      assumptions: [],
      fabricPieces: 0,
      problem,
    };
  }
}
