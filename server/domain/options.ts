/* Ways out for an order that will miss its booked vessel. The baseline is the
   whole order by sea on that vessel; added cost is measured against it. Every
   figure comes from a record, an entered figure or a formula shown beside it. */
import { CONDITION_KINDS, STAGE_KEYS, type FIGURE_NAMES } from "../../shared/enums.js";
import { calendarOf } from "./calendar.js";
import { dayName, num } from "./format.js";
import type { Health, Order } from "./health.js";
import { current } from "./history.js";
import { madeThrough, projectFinish } from "./projection.js";
import type { Rows } from "./rows.js";

export type OptionId = "overtime" | "air" | "split" | "next_vessel";
export type OptionStatus = "available" | "to_propose" | "conditional" | "not_possible";
export type ConditionKind = (typeof CONDITION_KINDS)[number];
type FigureName = (typeof FIGURE_NAMES)[number];

/** `since` is the agreed ex-factory date, or the booked sailing when the whole order moves to the next one. */
export type Late = { days: number; since: string; sailing: boolean };
export type Option = {
  id: OptionId;
  title: string;
  status: OptionStatus;
  /** Why it is not possible, or what is still missing. */
  notes: string[];
  departures: { qty: number; how: string; date: string }[];
  departsBy: string | null;
  addedCost: number | null;
  formula: string;
  breakEven: { against: OptionId; pct: number }[];
  /** How much later than agreed the last pieces leave, in working days. */
  late: Late | null;
  /** Weight that travels by air, with its sum. Null when the weight per piece is unknown. */
  flown: { kg: number; formula: string } | null;
  /** True when the split quantity is only what the fabric could make. */
  estimate?: boolean;
  conditions: ConditionKind[];
};

export const OPTION_TITLES: Record<OptionId, string> = { overtime: "Recover with overtime", air: "Air everything", split: "Split the shipment", next_vessel: "Wait for the next vessel" };
export const CONDITION_LABELS: Record<ConditionKind, string> = {
  lc_partial_shipment: "Letter of credit allows partial shipment",
  packing_split: "Packing assortment allows a split",
  buyer_agrees_split: "Buyer agrees to a split",
  lc_later_date: "Letter of credit allows the later shipment date",
  buyer_agrees_later: "Buyer agrees to the later date",
};
const BUYER: ConditionKind[] = ["buyer_agrees_split", "buyer_agrees_later"];
/* Bangladesh Labour Act 2006, §§ 100, 102 & 108: 8 h regular, 10 h max/day (60 h/week, 56 h/week yearly average). */
export const LEGAL_MAX_HOURS = 10;

export function inputsOf(rows: Rows, order: Order) {
  const mine = <T extends { orderId: string }>(list: T[]) => list.filter((x) => x.orderId === order.id);
  const figures = current(mine(rows.figures));
  return {
    figures,
    figure: (name: FigureName, colour = "") => figures.find((f) => f.name === name && (f.colour ?? "") === colour),
    conditions: current(mine(rows.conditions)),
    confirmations: current(mine(rows.dispatchConfirmations)),
    colours: mine(rows.orderColours),
    shipment: rows.shipments.find((x) => x.orderId === order.id),
  };
}

/** The most that can leave on the booked vessel: packed so far plus what packing can add. */
export function packableByCutoff(rows: Rows, order: Order, health: Health, today: string) {
  const packed = health.stages.find((x) => x.stage === "packing")?.good ?? 0;
  const daily = health.input.rates.packing || (rows.orderStages.find((x) => x.orderId === order.id && x.stage === "packing")?.dailyPlan ?? 0);
  const cutoff = rows.shipments.find((x) => x.orderId === order.id)?.bookingCutoff ?? order.shipCutoff;
  return Math.min(order.qty, packed + madeThrough({ ...health.input, calendar: calendarOf(rows), today }, "packing", cutoff, daily));
}

export function buildOptions(rows: Rows, order: Order, health: Health, today: string) {
  const { figure, conditions, confirmations, colours, shipment } = inputsOf(rows, order);
  const likely = health.projected.likely;
  const needed = health.missesVessel;
  const left = order.qty - health.shipped;
  /* Pieces an earlier decision already booked by air. */
  const flying = shipment?.mode === "air" ? left : Math.min(left, shipment?.restQty ?? 0);
  const apart = flying > 0 || health.shipped > 0;
  const state = (kind: ConditionKind) => conditions.find((c) => c.kind === kind)?.state ?? "unknown";
  const cutoff = dayName(order.shipCutoff);
  const booked = shipment?.etd ?? order.shipCutoff;
  const lateBy = (date: string, since: string, sailing = false): Late | null => (date > since ? { days: calendarOf(rows).workingDaysThrough(since, date) - 1, since, sailing } : null);

  /* Conditions decide whether an option can be chosen now, proposed, or not at all. */
  const gate = (required: ConditionKind[], buyer: ConditionKind | null, missing: string[] = []): Pick<Option, "status" | "notes" | "conditions"> => {
    const all = [...required, ...(buyer ? [buyer] : [])];
    const refused = all.filter((k) => state(k) === "not_allowed");
    if (refused.length) return { status: "not_possible", notes: refused.map((k) => `Not allowed: ${CONDITION_LABELS[k].toLowerCase()}.`), conditions: all };
    const open = [...missing, ...required.filter((k) => state(k) === "unknown").map((k) => `Not yet confirmed: ${CONDITION_LABELS[k].toLowerCase()}.`)];
    if (open.length) return { status: "conditional", notes: open, conditions: all };
    if (buyer && state(buyer) !== "confirmed") return { status: "to_propose", notes: ["The buyer has not agreed yet, so this goes out as a request."], conditions: all };
    return { status: "available", notes: [], conditions: all };
  };
  const flownOf = (departures: Option["departures"]) => {
    const weight = figure("kg_per_piece")?.value;
    const pieces = departures.filter((d) => d.how.startsWith("Air")).reduce((total, d) => total + d.qty, 0);
    return weight === undefined || !departures.length ? null : { kg: pieces * weight, formula: `${num(pieces)} pieces by air × ${weight} kg` };
  };
  const impossible = (id: OptionId, why: string): Option => ({ id, title: OPTION_TITLES[id], status: "not_possible", notes: [why], departures: [], departsBy: null, addedCost: null, formula: "", breakEven: [], late: null, flown: null, conditions: [] });
  const make = (id: OptionId, departures: Option["departures"], addedCost: number | null, formula: string, gated: Pick<Option, "status" | "notes" | "conditions">, late: Late | null = null): Option => ({
    id, title: OPTION_TITLES[id], departures, departsBy: departures.map((d) => d.date).sort().at(-1) ?? null, addedCost, formula, breakEven: [], late, flown: flownOf(departures), ...gated,
  });

  const kg = figure("kg_per_piece")?.value;
  const air = figure("air_rate_per_kg")?.value;
  const sea = figure("sea_rate_per_kg")?.value;
  const missingFreight: string[] = [
    ...(kg === undefined ? ["chargeable kg per piece"] : []),
    ...(air === undefined ? ["air freight rate"] : []),
    ...(sea === undefined ? ["sea freight rate"] : []),
  ];
  const freight = missingFreight.length === 0;
  const airCost = (pieces: number) => (freight ? pieces * kg! * (air! - sea!) : null);
  const airFormula = (pieces: number) =>
    freight
      ? `${num(pieces)} pieces × ${kg} kg × (${usd2(air!)} air − ${usd2(sea!)} sea per kg)`
      : `Missing: ${missingFreight.join(", ")}.`;
  const noRates = freight ? [] : [`Missing freight inputs: ${missingFreight.join(", ")}.`];

  const overtime = (): Option => {
    const regular = figure("regular_hours")?.value;
    const entered = figure("max_hours")?.value;
    const rate = figure("overtime_cost_per_line_hour")?.value;
    if (!regular || !entered || rate === undefined) return make("overtime", [], null, "", { status: "conditional", notes: ["Working hours and the cost per line-hour have not been entered."], conditions: [] });
    const max = Math.min(entered, LEGAL_MAX_HOURS);
    const factor = max / regular;
    const waits = STAGE_KEYS.some((k) => health.input.holds[k].now < health.input.remaining[k]);
    const short = health.input.holds.cutting.now < health.input.remaining.cutting ? "fabric" : "material";
    const scaled = Object.fromEntries(Object.entries(health.input.rates).map(([k, v]) => [k, v * factor])) as typeof health.input.rates;
    const finish = projectFinish({ ...health.input, rates: scaled });
    if (health.firstLate) return impossible("overtime", "The part booked by sea cannot be packed in time.");
    if (!finish || finish > order.shipCutoff) {
      const unlimited = projectFinish({ ...health.input, rates: { cutting: 1e9, sewing: 1e9, finishing: 1e9, packing: 1e9 } });
      return impossible("overtime", !unlimited || unlimited > order.shipCutoff
        ? waits
          ? `Extra hours cannot recover this: the missing ${short} arrives too late for the ${cutoff} cut-off.`
          : `Extra hours cannot recover this: the planned start dates are too late for the ${cutoff} cut-off.`
        : `Even at ${max} hours a day, packing finishes ${finish ? dayName(finish) : "too late"}, after the ${cutoff} cut-off.`);
    }
    const lines = new Set(rows.productionReports.filter((r) => r.orderId === order.id && r.stage === "sewing").map((r) => r.lineId)).size || 1;
    /* No extra hours are paid on a day the factory is shut. */
    let days = calendarOf(rows).workingDaysThrough(today, finish);
    const { output, calendar } = health.input;
    if (output) for (let day = calendar.nextWorkingDay(today); day <= finish; day = calendar.addWorkingDays(day, 1)) if (STAGE_KEYS.every((k) => output(day, k) <= 0)) days -= 1;
    const hours = (max - regular) * lines * days;
    return make("overtime", [...(left > flying ? [{ qty: left - flying, how: "Sea, booked vessel", date: booked }] : []), ...(flying ? [{ qty: flying, how: "Air, as booked", date: order.shipCutoff }] : [])], hours * rate, `${max - regular} h × ${lines} lines × ${days} days × ${usd2(rate)} per line-hour`, gate([], null));
  };

  const airAll = (): Option => {
    if (!likely) return impossible("air", "No completion date can be estimated yet.");
    /* Flying after the agreed date is still late, so the buyer has to accept it. */
    const late = lateBy(likely, order.exFactoryDate);
    /* Already booked to fly and the vessel part is fine: only the flight moves. */
    if (flying && !health.firstLate) {
      const sea = left - flying;
      return {
        ...make("air", [...(sea > 0 ? [{ qty: sea, how: "Sea, booked vessel", date: booked }] : []), { qty: flying, how: "Air, when packed", date: likely }], 0, "These pieces are already booked by air, so no freight is added", gate([], "buyer_agrees_later"), late),
        title: "Move the flight",
      };
    }
    return make("air", [{ qty: left, how: "Air, when packed", date: likely }], airCost(left - flying), airFormula(left - flying), gate([], late && "buyer_agrees_later", noRates), late);
  };

  const split = (): Option => {
    if (apart) return impossible("split", "Part of this order has already left or is booked to fly.");
    if (!colours.length) return impossible("split", "Pieces per colour have not been recorded for this order.");
    if (!likely) return impossible("split", "No date can be estimated for the second part.");
    const estimate = health.materials.reduce((total, m) => total + (m.canMake ?? 0), 0);
    const confirmedByColour = new Map(confirmations.map((x) => [x.colour, x.qty]));
    const hasAll = colours.every((c) => confirmedByColour.has(c.colour));
    const confirmedTotal = hasAll ? colours.reduce((total, c) => total + confirmedByColour.get(c.colour)!, 0) : 0;
    const packLimit = packableByCutoff(rows, order, health, today);
    const exceeded =
      hasAll &&
      (colours.some((c) => confirmedByColour.get(c.colour)! > (health.materials.find((m) => m.colour === c.colour && m.canMake !== null)?.canMake ?? 0)) ||
        confirmedTotal > packLimit);
    const confirmed = hasAll && !exceeded;
    const first = Math.min(order.qty, confirmed ? confirmedTotal : Math.min(estimate, packLimit));
    const rest = order.qty - first;
    if (first <= 0 || rest <= 0) return impossible("split", "There is nothing to split: all or none of the order can make the vessel.");
    const missing = confirmed
      ? []
      : [
          exceeded
            ? "The floor's confirmed quantity is now above what fabric or packing can support by the cut-off. Ask the floor to confirm again."
            : "The floor has not confirmed how much of each colour can be ready by the cut-off.",
        ];
    return {
      ...make("split", [{ qty: first, how: "Sea, booked vessel", date: booked }, { qty: rest, how: "Air, when packed", date: likely }], airCost(rest), airFormula(rest), gate(["lc_partial_shipment", "packing_split"], "buyer_agrees_split", [...missing, ...noRates]), lateBy(likely, order.exFactoryDate)),
      estimate: !confirmed,
    };
  };

  const next = (): Option => {
    if (apart) return impossible("next_vessel", "Part of this order has already left or is booked to fly.");
    if (!shipment?.nextEtd || !shipment.nextBookingCutoff) return impossible("next_vessel", "No later sailing is recorded.");
    if (!likely || likely > shipment.nextBookingCutoff) return impossible("next_vessel", `The order is not projected to be packed by the next cut-off, ${dayName(shipment.nextBookingCutoff)}.`);
    return make("next_vessel", [{ qty: order.qty, how: "Sea, next vessel", date: shipment.nextEtd }], 0, "No added freight counted", gate(["lc_later_date"], "buyer_agrees_later"), lateBy(shipment.nextEtd, booked, true));
  };

  const options = needed ? [overtime(), airAll(), split(), next()] : [];
  const open = options.filter((o) => o.status !== "not_possible");

  /* Break-even: the discount that would cost as much as another option. It is arithmetic, not a prediction. */
  const fob = figure("fob_per_piece")?.value;
  const waiting = open.find((o) => o.id === "next_vessel");
  if (waiting && fob) waiting.breakEven = open.filter((o) => o.id !== "next_vessel" && o.addedCost !== null).map((o) => ({ against: o.id, pct: (o.addedCost! / (left * fob)) * 100 }));

  /* Labels are computed here and nowhere else. The next vessel is left out of the
     cost label because the discount it may draw is unknown. */
  const costed = open.filter((o) => o.id !== "next_vessel" && o.addedCost !== null);
  const least = Math.min(...costed.map((o) => o.addedCost!));
  const dated = open.filter((o) => o.departsBy);
  const soonest = dated.map((o) => o.departsBy!).sort()[0];
  return {
    needed,
    missingFreight,
    options,
    lowestCost: costed.filter((o) => o.addedCost === least).map((o) => o.id),
    earliest: dated.filter((o) => o.departsBy === soonest).map((o) => o.id),
  };
}
export type Options = ReturnType<typeof buildOptions>;

export const usd2 = (n: number) => `$${n.toFixed(2)}`;

/** What a decision was made on. Kept with it, and compared later. */
export function snapshot(rows: Rows, order: Order, health: Health, option: Option) {
  const { figures, conditions, confirmations } = inputsOf(rows, order);
  return {
    option: option.id,
    title: option.title,
    /** The agreement this option waits for, if any. */
    buyer: option.conditions.find((k) => BUYER.includes(k)) ?? null,
    /* What the buyer email says about the order itself. */
    order: [order.buyerId, order.style, order.exFactoryDate].join(" · "),
    departures: option.departures,
    late: option.late,
    addedCost: option.addedCost,
    projected: health.projected.likely,
    figures: figures.map((f) => `${f.name}:${f.colour ?? ""}=${f.value}`).sort(),
    conditions: CONDITION_KINDS.flatMap((k) => {
      const value = conditions.find((c) => c.kind === k)?.state ?? "unknown";
      /* A buyer saying yes is what a proposal waits for, so it is not a change. */
      return BUYER.includes(k) && value !== "not_allowed" ? [] : [`${k}=${value}`];
    }),
    confirmations: confirmations.map((c) => `${c.colour}=${c.qty}`).sort(),
  };
}
export type Snapshot = ReturnType<typeof snapshot>;

/** How much less an option adds than flying the whole order, the usual way out.
    Only options with a known added cost count. Waiting for the next vessel is left
    out, since the discount the buyer would ask is unknown. */
export function belowAir(options: Option[], option: Option): { amount: number; pct: number; air: number } | null {
  const air = options.find((o) => o.id === "air");
  if (!air || air.status === "not_possible" || !air.addedCost || air.addedCost <= 0) return null;
  if (option.id === "air" || option.id === "next_vessel" || option.status === "not_possible" || option.addedCost === null) return null;
  const amount = air.addedCost - option.addedCost;
  return amount > 0 ? { amount, pct: (amount / air.addedCost) * 100, air: air.addedCost } : null;
}
