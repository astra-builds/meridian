/* One deterministic scenario. Every date derives from the demo clock. Risks are
   never seeded: they are computed from these records (invariant 12). The fabric
   delay message is not here either, because a person adds it in the demo. */
import type { StageKey } from "../../shared/enums.js";
import { addDays, addWorkingDays, isWorkingDay, nextWorkingDay } from "../domain/calendar.js";
import { DEMO_TODAY, START_MINUTES, instant } from "../domain/clock.js";
import type { Db } from "./client.js";
import * as s from "./schema.js";

const day = (offset: number) => addDays(DEMO_TODAY, offset);
const workDay = (offset: number) => nextWorkingDay(day(offset));
const at = (offset: number, hhmm: string) => `${day(offset)}T${hhmm}:00+06:00`;

/* mulberry32: the same seed always gives the same background orders. */
function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const BUYERS = { northgate: "Northgate Apparel", halden: "Halden & Co", mareno: "Mareno", solstice: "Solstice" };
const FACTORIES = { dhk3: "Dhaka · Unit 3", gzp1: "Gazipur · Unit 1", ctg2: "Chattogram · Unit 2", nar4: "Narayanganj · Unit 4" };
type BuyerId = keyof typeof BUYERS;
type FactoryId = keyof typeof FACTORIES;
const STAGES: StageKey[] = ["cutting", "sewing", "finishing", "packing"];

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

export function buildSeed() {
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
      ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ id: `${f}-L${n}`, factoryId: f, name: `Line ${n}` })),
      ...(["cutting", "finishing", "packing"] as const).map((k) => ({ id: `${f}-${k}`, factoryId: f, name: `${k[0].toUpperCase()}${k.slice(1)} section` })),
    ]),
    personas: [
      { id: "manager", name: "Farid", role: "manager" as const, buyerId: null, factoryId: null },
      { id: "nadia", name: "Nadia", role: "merchandiser" as const, buyerId: null, factoryId: null },
      { id: "rafi", name: "Rafi", role: "merchandiser" as const, buyerId: null, factoryId: null },
      { id: "jahid", name: "Jahid", role: "operator" as const, buyerId: null, factoryId: "dhk3" },
      { id: "northgate", name: "Emma · Northgate", role: "buyer" as const, buyerId: "northgate", factoryId: null },
    ],
    orders: [] as (typeof s.orders.$inferInsert)[],
    orderStages: [] as (typeof s.orderStages.$inferInsert)[],
    productionReports: [] as (typeof s.productionReports.$inferInsert)[],
    materialRequirements: [] as (typeof s.materialRequirements.$inferInsert)[],
    materialEvents: [] as (typeof s.materialEvents.$inferInsert)[],
    shipments: [] as (typeof s.shipments.$inferInsert)[],
    shipmentMilestones: [] as (typeof s.shipmentMilestones.$inferInsert)[],
    messages: [] as (typeof s.messages.$inferInsert)[],
    proposals: [] as (typeof s.proposals.$inferInsert)[],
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
      rows.orderStages.push({ orderId: id, stage, targetQty: o.qty, plannedStart: addWorkingDays(plannedEnd, -Math.ceil(o.qty / daily)), plannedEnd, dailyPlan: daily });

      const total = Math.round((o.qty * o.pct[i]) / 100);
      let days = history(total, daily, random);
      /* The story: the last three sewing days are short because Line 7 is at 74%. */
      const story = o.po === "PO-2048" && stage === "sewing";
      if (story) {
        const recent = 970 + 930 + 740;
        days = [...[1, 2, 3].map((n) => ({ date: addWorkingDays(DEMO_TODAY, -n), qty: recent })), ...history(total - recent * 3, daily, random).map((d) => ({ ...d, date: addWorkingDays(d.date, -3) }))];
      }
      days.forEach(({ date, qty }, d) => {
        const lineIds = stage === "sewing" ? o.sewingLines.map((n) => `${o.factory}-L${n}`) : [`${o.factory}-${stage}`];
        const split = story && d < 3 ? [970, 930, 740] : lineIds.map((_, n) => Math.floor(qty / lineIds.length) + (n < qty % lineIds.length ? 1 : 0));
        lineIds.forEach((lineId, n) => {
          rows.productionReports.push({ id: `rep-${id}-${stage}-${lineId}-${date}`, orderId: id, stage, lineId, reportDate: date, good: split[n], reportedBy: "jahid", reportedAt: `${date}T18:00:00+06:00` });
        });
      });
    });

    const shipmentId = `shp-${id}`;
    rows.shipments.push({ id: shipmentId, orderId: id, route: o.po === "PO-2057" ? "CGP → RTM" : o.po === "PO-2051" ? "CGP → FXT" : "CGP → HAM", vessel: `Sailing ${etd}`, bookingCutoff: cutoff, etd });
    ([["ex_factory", exFactory], ["booking_cutoff", cutoff], ["etd", etd]] as const).forEach(([kind, plannedAt]) => rows.shipmentMilestones.push({ id: `${shipmentId}-${kind}`, shipmentId, kind, plannedAt }));
  }

  /* Materials: what is needed, what has arrived, what is promised. */
  const need = (po: string, key: string, item: string, colour: string | null, unit: string, required: number, needBy: string, supplierId: string, received: number, promise?: { qty: number; date: string }) => {
    const id = `mat-${po}-${key}`;
    rows.materialRequirements.push({ id, orderId: po, item, colour, unit, requiredQty: required, needBy, supplierId });
    if (received) rows.materialEvents.push({ id: `${id}-in`, requirementId: id, kind: "receipt", qty: received, date: day(-9), state: "confirmed", sourceType: "store", actorId: "nadia", recordedAt: at(-9, "11:00") });
    if (promise) rows.materialEvents.push({ id: `${id}-eta`, requirementId: id, kind: "commitment", qty: promise.qty, date: promise.date, state: "confirmed", sourceType: "purchase_order", actorId: "nadia", recordedAt: at(-12, "15:00") });
  };
  need("po-2048", "olive", "Shell fabric · twill", "Olive", "m", 14000, day(1), "alba", 10000, { qty: 4000, date: day(1) });
  need("po-2048", "navy", "Shell fabric · twill", "Navy", "m", 9000, day(1), "alba", 9000);
  need("po-2048", "black", "Shell fabric · twill", "Black", "m", 5600, day(1), "alba", 5600);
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

  /* Earlier messages, already added and confirmed by the merchandiser. */
  const past = (key: string, party: "supplier" | "buyer", partyId: string, sender: string, body: string, sentAt: string, po: string, category: string, summary: string) => {
    const id = `msg-${key}`;
    rows.messages.push({ id, externalId: id, channel: "pasted", addedBy: "nadia", direction: "inbound", partyType: party, partyId, senderName: sender, body, sentAt, orderId: po, status: "confirmed" });
    rows.proposals.push({ id: `prop-${key}`, messageId: id, category, orderId: po, candidateOrderIds: [po], fields: {}, method: "person", status: "confirmed", reviewedBy: "nadia", reviewedAt: sentAt });
    rows.events.push({ id: `evt-${key}`, orderId: po, type: category, summary, sourceType: "message", sourceId: id, actorId: "nadia", occurredAt: sentAt });
  };
  past("imran", "supplier", "pearl", "Imran · Pearl Laundry", "Our dryer is down. Back in two days, maybe three.", at(0, "08:55"), "po-2066", "capacity_loss", "Pearl Laundry dryer down for 2 to 3 days");
  past("anika", "buyer", "halden", "Anika · Halden & Co", "Please confirm the fit change is in the next sample.", at(-1, "07:40"), "po-2051", "buyer_request", "Halden & Co asked to confirm the fit change");
  past("karim", "supplier", "kumo", "Karim · Kumo Trims", "Buttons and labels for the Solstice shirts are in your store. Gate pass 1187.", at(0, "07:52"), "po-2063", "trims_received", "Buttons and labels received in full");

  rows.events.push({ id: "evt-2048-line7", orderId: "po-2048", type: "production_report", summary: "Line 7 sewing at 74% of plan for the third working day", sourceType: "production_report", sourceId: `rep-po-2048-sewing-dhk3-L7-${addWorkingDays(DEMO_TODAY, -1)}`, actorId: "jahid", occurredAt: instant(addWorkingDays(DEMO_TODAY, -1), 18 * 60) });

  return rows;
}

/** Restores the scenario and the clock. The AI cache (ai_calls) is left alone. */
export async function seedDb(db: Db) {
  const rows = buildSeed();
  if (rows.productionReports.some((r) => !isWorkingDay(r.reportDate))) throw new Error("seed has a report on a day off");
  const tables = [s.actions, s.risks, s.events, s.proposals, s.messages, s.shipmentMilestones, s.shipments, s.materialEvents, s.materialRequirements, s.productionReports, s.orderStages, s.orders, s.personas, s.lines, s.factories, s.suppliers, s.buyers, s.settings];
  const insert = <T extends Parameters<typeof db.insert>[0]>(table: T, values: T["$inferInsert"][]) =>
    Array.from({ length: Math.ceil(values.length / 50) }, (_, i) => db.insert(table).values(values.slice(i * 50, i * 50 + 50)));
  const [first, ...rest] = [
    ...tables.map((table) => db.delete(table)),
    ...insert(s.buyers, rows.buyers),
    ...insert(s.suppliers, rows.suppliers),
    ...insert(s.factories, rows.factories),
    ...insert(s.lines, rows.lines),
    ...insert(s.personas, rows.personas),
    ...insert(s.orders, rows.orders),
    ...insert(s.orderStages, rows.orderStages),
    ...insert(s.productionReports, rows.productionReports),
    ...insert(s.materialRequirements, rows.materialRequirements),
    ...insert(s.materialEvents, rows.materialEvents),
    ...insert(s.shipments, rows.shipments),
    ...insert(s.shipmentMilestones, rows.shipmentMilestones),
    ...insert(s.messages, rows.messages),
    ...insert(s.proposals, rows.proposals),
    ...insert(s.events, rows.events),
    ...insert(s.settings, rows.settings),
  ];
  /* One batch is one transaction and one round trip to a remote database. */
  await db.batch([first, ...rest]);
}
