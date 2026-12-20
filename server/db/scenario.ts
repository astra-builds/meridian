/* One deterministic scenario, with no database code, so the browser prototype
   and the server start from the same rows. Every date derives from the demo clock. Risks are
   never seeded: they are computed from these records (invariant 12). The fabric
   delay is not here either, because a person records it in the demo. */
import type { StageKey } from "../../shared/enums.js";
import { addDays, makeCalendar } from "../domain/calendar.js";
import { DEMO_TODAY, START_MINUTES, instant } from "../domain/clock.js";
import type { Rows } from "../domain/rows.js";
import { rng } from "./random.js";
import type * as s from "./schema.js";

const HOLIDAYS = [{ id: "holiday-victory", date: "2026-12-16", name: "Victory Day" }];
const { addWorkingDays, nextWorkingDay } = makeCalendar(HOLIDAYS.map((h) => h.date));
const day = (offset: number) => addDays(DEMO_TODAY, offset);
const workDay = (offset: number) => nextWorkingDay(day(offset));
const at = (offset: number, hhmm: string) => `${day(offset)}T${hhmm}:00+06:00`;

const BUYERS = { northgate: "Northgate Apparel", halden: "Halden & Co", mareno: "Mareno", solstice: "Solstice" };
const FACTORIES = { dhk3: "Dhaka · Unit 3", gzp1: "Gazipur · Unit 1", ctg2: "Chattogram · Unit 2", nar4: "Narayanganj · Unit 4" };
type BuyerId = keyof typeof BUYERS;
type FactoryId = keyof typeof FACTORIES;
const STAGES: StageKey[] = ["cutting", "sewing", "finishing", "packing"];
const OPERATORS: Record<FactoryId, string> = { dhk3: "jahid", gzp1: "sumi", ctg2: "tanvir", nar4: "rumana" };

type Spec = {
  po: string;
  buyer: BuyerId;
  factory: FactoryId;
  style: string;
  qty: number;
  exf: number; // days after the demo date
  cutoff?: number;
  etd?: number;
  pct: [number, number, number, number];
  sewingLines: number[];
  merchandiser?: string;
};

const STORY: Spec[] = [
  { po: "PO-2048", buyer: "northgate", factory: "dhk3", style: "Utility jacket", qty: 18000, exf: 5, cutoff: 8, etd: 10, pct: [80, 72, 58, 35], sewingLines: [5, 6, 7] },
  { po: "PO-2051", buyer: "halden", factory: "gzp1", style: "Rib tee", qty: 32400, exf: 8, cutoff: 9, etd: 13, pct: [100, 55, 40, 20], sewingLines: [1, 2, 3] },
  { po: "PO-2057", buyer: "mareno", factory: "ctg2", style: "Chino", qty: 18000, exf: 7, cutoff: 8, etd: 10, pct: [100, 100, 96, 88], sewingLines: [1] },
  { po: "PO-2060", buyer: "northgate", factory: "dhk3", style: "Fleece zip", qty: 36000, exf: 15, cutoff: 16, etd: 19, pct: [90, 48, 30, 10], sewingLines: [1, 2, 3, 8] },
  { po: "PO-2063", buyer: "solstice", factory: "gzp1", style: "Poplin shirt", qty: 24000, exf: 23, cutoff: 24, etd: 27, pct: [0, 0, 0, 0], sewingLines: [4] },
  { po: "PO-2066", buyer: "halden", factory: "ctg2", style: "Denim jacket", qty: 12600, exf: 15, cutoff: 16, etd: 19, pct: [70, 40, 10, 0], sewingLines: [2] },
];

const BACKGROUND: [BuyerId, string, number, FactoryId, number, [number, number, number, number]][] = [
  ["northgate", "Cargo trouser", 22000, "dhk3", 19, [60, 30, 12, 0]],
  ["mareno", "Oxford shirt", 15000, "ctg2", 9, [100, 92, 80, 64]],
  ["solstice", "Linen shirt", 9600, "gzp1", 14, [100, 66, 40, 18]],
  ["halden", "Crew sweatshirt", 27000, "nar4", 12, [100, 74, 52, 30]],
  ["mareno", "Shorts", 30000, "nar4", 21, [72, 40, 16, 0]],
  ["northgate", "Quilted vest", 14400, "dhk3", 26, [24, 0, 0, 0]],
  ["solstice", "Polo", 38000, "gzp1", 16, [100, 70, 48, 22]],
  ["halden", "Jogger", 21000, "nar4", 24, [44, 18, 0, 0]],
  ["mareno", "Overshirt", 11200, "ctg2", 28, [30, 0, 0, 0]],
  ["northgate", "Rain shell", 16800, "dhk3", 30, [12, 0, 0, 0]],
  ["solstice", "Dress", 8400, "gzp1", 10, [100, 96, 86, 70]],
  ["halden", "Hoodie", 25200, "nar4", 33, [8, 0, 0, 0]],
  ["mareno", "Knit tee", 42000, "ctg2", 19, [80, 52, 30, 8]],
  ["northgate", "Field jacket", 12000, "dhk3", 37, [0, 0, 0, 0]],
];

/** Packed weight of one piece, in kg. Illustrative. */
const KG: Record<string, number> = { "Rib tee": 0.2, Chino: 0.5, "Fleece zip": 0.6, "Poplin shirt": 0.3, "Cargo trouser": 0.6, "Oxford shirt": 0.3, "Linen shirt": 0.25, "Crew sweatshirt": 0.5, Shorts: 0.35, "Quilted vest": 0.5, Polo: 0.3, Jogger: 0.45, Overshirt: 0.5, "Rain shell": 0.5, Dress: 0.35, Hoodie: 0.6, "Knit tee": 0.2, "Field jacket": 0.8 };

const DAILY_2048: Record<StageKey, number> = { cutting: 3000, sewing: 3000, finishing: 2600, packing: 2400 };

/** Splits a total over the working days before today, newest day first. */
function history(total: number, daily: number, random: () => number) {
  const out: { date: string; qty: number }[] = [];
  let date = DEMO_TODAY;
  for (let left = total; left > 0; ) {
    date = addWorkingDays(date, -1);
    const qty = Math.min(left, Math.round(daily * (0.97 + random() * 0.06)));
    out.push({ date, qty });
    left -= qty;
  }
  return out;
}

export function buildSeed(): Rows {
  const random = rng(2048);
  const rows = {
    buyers: Object.entries(BUYERS).map(([id, name]) => ({ id, name })),
    suppliers: [
      { id: "alba", name: "Alba Fabrics", kind: "fabric" as const },
      { id: "kumo", name: "Kumo Trims", kind: "trims" as const },
      { id: "pearl", name: "Pearl Laundry", kind: "wash" as const },
      { id: "sahin", name: "Sahin Yarn", kind: "fabric" as const },
    ],
    factories: Object.entries(FACTORIES).map(([id, name]) => ({ id, name })),
    lines: Object.keys(FACTORIES).flatMap((f) => [
      ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ id: `${f}-L${n}`, factoryId: f, stage: "sewing" as const, name: `Line ${n}` })),
      ...(["cutting", "finishing", "packing"] as const).map((k) => ({ id: `${f}-${k}`, factoryId: f, stage: k, name: `${k[0].toUpperCase()}${k.slice(1)} section` })),
    ]),
    holidays: HOLIDAYS.map((h) => ({ ...h })),
    personas: [
      { id: "manager", name: "Farid", role: "manager" as const, factoryId: null },
      { id: "nadia", name: "Nadia", role: "merchandiser" as const, factoryId: null },
      { id: "rafi", name: "Rafi", role: "merchandiser" as const, factoryId: null },
      { id: "jahid", name: "Jahid", role: "operator" as const, factoryId: "dhk3" },
      { id: "sumi", name: "Sumi", role: "operator" as const, factoryId: "gzp1" },
      { id: "tanvir", name: "Tanvir", role: "operator" as const, factoryId: "ctg2" },
      { id: "rumana", name: "Rumana", role: "operator" as const, factoryId: "nar4" },
    ],
    orders: [] as (typeof s.orders.$inferInsert)[],
    orderStages: [] as (typeof s.orderStages.$inferInsert)[],
    productionReports: [] as (typeof s.productionReports.$inferInsert)[],
    materialRequirements: [] as (typeof s.materialRequirements.$inferInsert)[],
    materialEvents: [] as (typeof s.materialEvents.$inferInsert)[],
    orderColours: [] as (typeof s.orderColours.$inferInsert)[],
    figures: [] as (typeof s.figures.$inferInsert)[],
    conditions: [] as (typeof s.conditions.$inferInsert)[],
    approvals: [] as (typeof s.approvals.$inferInsert)[],
    dispatchConfirmations: [] as (typeof s.dispatchConfirmations.$inferInsert)[],
    departures: [] as (typeof s.departures.$inferInsert)[],
    actions: [] as (typeof s.actions.$inferInsert)[],
    shipments: [] as (typeof s.shipments.$inferInsert)[],
    events: [] as (typeof s.events.$inferInsert)[],
    settings: [{ key: "clock_minutes", value: String(START_MINUTES) }],
  };

  const specs: Spec[] = [
    ...STORY,
    ...BACKGROUND.map(([buyer, style, qty, factory, exf, pct], i): Spec => ({ po: `PO-${2070 + i * 3}`, buyer, style, qty, factory, exf, pct, sewingLines: [1 + (i % 4)], merchandiser: i % 3 === 2 ? "rafi" : "nadia" })),
  ];

  for (const o of specs) {
    const id = o.po.toLowerCase();
    const exFactory = workDay(o.exf);
    const cutoff = nextWorkingDay(o.cutoff === undefined ? addDays(exFactory, 2) : day(o.cutoff));
    const etd = nextWorkingDay(o.etd === undefined ? addDays(cutoff, 2) : day(o.etd));
    rows.orders.push({ id, poNumber: o.po, buyerId: o.buyer, merchandiserId: o.merchandiser ?? "nadia", factoryId: o.factory, style: o.style, qty: o.qty, exFactoryDate: exFactory, shipCutoff: cutoff });

    STAGES.forEach((stage, i) => {
      const daily = o.po === "PO-2048" ? DAILY_2048[stage] : Math.round(o.qty / 8);
      const plannedEnd = addWorkingDays(exFactory, [-6, -3, -1, 0][i]);

      const total = Math.round((o.qty * o.pct[i]) / 100);
      let days = history(total, daily, random);
      /* The story: the last three sewing days are short because Line 7 is at 74%. */
      const story = o.po === "PO-2048" && stage === "sewing";
      if (story) {
        const recent = 970 + 930 + 740;
        days = [...[1, 2, 3].map((n) => ({ date: addWorkingDays(DEMO_TODAY, -n), qty: recent })), ...history(total - recent * 3, daily, random).map((d) => ({ ...d, date: addWorkingDays(d.date, -3) }))];
      }
      /* Planned to date is daily plan × working days since the planned start.
         PO-2048 is set so sewing trails it; PO-2066 sewing trails by a little (Watch). */
      const trailing = o.po === "PO-2066" && stage === "sewing";
      const plannedDays = o.po === "PO-2048" ? [5, 5, 4, 2][i] : Math.max(0, days.length - (trailing ? 0 : 1));
      rows.orderStages.push({ orderId: id, stage, targetQty: o.qty, plannedStart: addWorkingDays(DEMO_TODAY, -plannedDays), plannedEnd, dailyPlan: daily });

      days.forEach(({ date, qty }, d) => {
        const lineIds = stage === "sewing" ? o.sewingLines.map((n) => `${o.factory}-L${n}`) : [`${o.factory}-${stage}`];
        const split = story && d < 3 ? [970, 930, 740] : lineIds.map((_, n) => Math.floor(qty / lineIds.length) + (n < qty % lineIds.length ? 1 : 0));
        lineIds.forEach((lineId, n) => {
          rows.productionReports.push({ id: `rep-${id}-${stage}-${lineId}-${date}`, orderId: id, stage, lineId, reportDate: date, good: split[n], reportedBy: OPERATORS[o.factory], reportedAt: `${date}T18:00:00+06:00` });
        });
      });
    });

    const shipmentId = `shp-${id}`;
    const nextEtd = nextWorkingDay(addDays(etd, 7));
    rows.shipments.push({ id: shipmentId, orderId: id, route: o.po === "PO-2057" ? "CGP → RTM" : o.po === "PO-2051" ? "CGP → FXT" : "CGP → HAM", vessel: `Sailing ${etd}`, bookingCutoff: cutoff, etd, nextVessel: `Sailing ${nextEtd}`, nextBookingCutoff: nextWorkingDay(addDays(cutoff, 7)), nextEtd });
  }

  /* Materials: what is needed, what has arrived, what is promised. */
  const need = (po: string, key: string, item: string, colour: string | null, unit: string, required: number | null, needBy: string, supplierId: string, received: number, promise?: { qty: number; date: string }) => {
    const id = `mat-${po}-${key}`;
    rows.materialRequirements.push({ id, orderId: po, item, colour, unit, requiredQty: required, neededFor: key === "trims" || key === "interlining" ? "sewing" : "cutting", needBy, supplierId, chosenBy: po === "po-2048" && supplierId === "alba" ? "buyer" : "factory" });
    if (received) rows.materialEvents.push({ id: `${id}-in`, requirementId: id, kind: "receipt", qty: received, date: day(-9), state: "confirmed", sourceType: "store", actorId: OPERATORS[rows.orders.find((o) => o.id === po)!.factoryId as FactoryId], recordedAt: at(-9, "11:00") });
    if (promise) rows.materialEvents.push({ id: `${id}-eta`, requirementId: id, kind: "commitment", qty: promise.qty, date: promise.date, state: "confirmed", sourceType: "purchase_order", actorId: "nadia", recordedAt: at(-12, "15:00") });
  };
  need("po-2048", "olive", "Shell fabric · twill", "Olive", "m", null, day(1), "alba", 10000, { qty: 4000, date: day(1) });
  need("po-2048", "navy", "Shell fabric · twill", "Navy", "m", null, day(1), "alba", 9200);
  need("po-2048", "black", "Shell fabric · twill", "Black", "m", null, day(1), "alba", 5600);
  need("po-2048", "interlining", "Interlining", null, "m", 9200, day(1), "kumo", 9200);
  need("po-2051", "rib", "Rib knit", "Navy", "kg", 7800, day(-5), "sahin", 7800);
  need("po-2063", "poplin", "Poplin", "White", "m", 36000, workDay(3), "alba", 30000, { qty: 6000, date: workDay(2) });
  need("po-2063", "trims", "Buttons and labels", null, "sets", 24000, workDay(1), "kumo", 24000);
  need("po-2066", "denim", "Denim 12 oz", "Indigo", "m", 22500, day(6), "sahin", 20700, { qty: 1800, date: day(6) });
  for (const o of rows.orders.slice(STORY.length)) {
    const id = o.id!;
    const started = rows.productionReports.some((r) => r.orderId === id);
    const qty = Math.round(o.qty! * 1.5);
    need(id, "fabric", "Main fabric", null, "m", qty, workDay(started ? -8 : 6), "alba", started ? qty : 0, started ? undefined : { qty, date: workDay(4) });
  }

  /* PO-2048 colours, and the illustrative figures its options are costed with.
     The colour names match the fabric rows above. */
  for (const [colour, pieces] of [["Olive", 8750], ["Navy", 5750], ["Black", 3500]] as const) {
    rows.orderColours.push({ orderId: "po-2048", colour, qty: pieces });
  }
  const figure = (name: (typeof s.figures.$inferInsert)["name"], value: number, colour = "") =>
    rows.figures.push({ id: `fig-po-2048-${name}${colour && `-${colour}`}`, orderId: "po-2048", name, colour, value, enteredBy: "nadia", enteredAt: at(-12, "15:00") });
  figure("fob_per_piece", 12);
  figure("kg_per_piece", 0.8);
  figure("air_rate_per_kg", 4.5);
  figure("sea_rate_per_kg", 0.5);
  for (const colour of ["Olive", "Navy", "Black"]) figure("fabric_per_piece", 1.6, colour);
  /* Bangladesh Labour Act 2006, §§ 100, 102 & 108: 8 h regular, 10 h max/day (60 h/week, 56 h/week yearly average). */
  figure("regular_hours", 8);
  figure("max_hours", 10);
  figure("overtime_cost_per_line_hour", 25);

  /* Illustrative weights and rates for the other orders, so a disruption across
     them can be costed. PO-2066 is left without any on purpose: a gap has to be
     seen as a gap. */
  for (const o of specs.filter((x) => x.po !== "PO-2048" && x.po !== "PO-2066")) {
    const id = o.po.toLowerCase();
    for (const [name, value] of [["kg_per_piece", KG[o.style] ?? 0.5], ["air_rate_per_kg", 4.5], ["sea_rate_per_kg", 0.5]] as const) {
      rows.figures.push({ id: `fig-${id}-${name}`, orderId: id, name, colour: "", value, enteredBy: o.merchandiser ?? "nadia", enteredAt: at(-12, "15:00") });
    }
  }

  /* What the buyer was asked to approve. Evidence beside the delays. */
  const waited = (key: string, item: string, sent: number, due: number, answered: number) => {
    const row = { orderId: "po-2048", item, sentOn: workDay(sent), answerDue: workDay(due), recordedBy: "nadia" };
    rows.approvals.push({ ...row, id: `apr-2048-${key}`, answeredOn: null, recordedAt: `${workDay(sent)}T15:00:00+06:00`, supersedesId: null }, { ...row, id: `apr-2048-${key}-answer`, answeredOn: workDay(answered), recordedAt: `${workDay(answered)}T11:00:00+06:00`, supersedesId: `apr-2048-${key}` });
  };
  waited("lab-dip", "Lab dip, olive", -42, -37, -33);
  waited("sample", "Pre-production sample", -30, -26, -26);

  /* The timeline starts with the records the story rests on. */
  const olive = "mat-po-2048-olive";
  rows.events.push(
    { id: "evt-2048-promise", orderId: "po-2048", type: "supplier_promise", summary: "Alba Fabrics promised the last 4,000 m of olive twill", sourceType: "material_event", sourceId: `${olive}-eta`, actorId: "nadia", occurredAt: at(-12, "15:00") },
    { id: "evt-2048-receipt", orderId: "po-2048", type: "fabric_arrival", summary: "10,000 m of olive twill received into store", sourceType: "material_event", sourceId: `${olive}-in`, actorId: "jahid", occurredAt: at(-9, "11:00") },
  );

  rows.events.push({ id: "evt-2048-line7", orderId: "po-2048", type: "production_report", summary: "Line 7 sewing at 74% of plan for the third working day", sourceType: "production_report", sourceId: `rep-po-2048-sewing-dhk3-L7-${addWorkingDays(DEMO_TODAY, -1)}`, actorId: "jahid", occurredAt: instant(addWorkingDays(DEMO_TODAY, -1), 18 * 60) });

  return rows;
}
