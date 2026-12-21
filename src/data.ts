/* Fixtures for the scrolling story, plus the types the shared panels draw. The
   product at /app computes its own figures from records; these mirror the
   seeded scenario after the supplier's promise slips. Figures are illustrative. */

export type Status = "ok" | "warn" | "risk";

export const STATUS_LABEL: Record<Status, string> = { ok: "On track", warn: "Watch", risk: "At risk" };
export const STATUS_COLOR: Record<Status, string> = { ok: "#7fae84", warn: "#f09a4d", risk: "#f3705b" };

/* ------------------------------ Dates ------------------------------ */
const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MO = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Thu 17 Dec": weekday computed from the date, never typed by hand. */
export const day = (d: number, m = 12, y = 2026) => {
  const t = new Date(Date.UTC(y, m - 1, d));
  return `${WD[t.getUTCDay()]} ${t.getUTCDate()} ${MO[t.getUTCMonth()]}`;
};

/** Demo clock: Mon 21 Dec 2026, 09:41, Dhaka. */
export const CLOCK = { date: day(21), time: "09:41", city: "Dhaka", minutes: 9 * 60 + 41 };
const CLOCK_UTC = Date.UTC(2026, 11, 21);

/** Whole days from the demo date to a date written by day(): "Sat 19 Dec" → 5.
    The sample runs from December 2026 into early 2027, so January and later
    months belong to 2027. */
export const daysUntil = (s: string) => {
  const [, d, m] = s.split(" ");
  const mi = MO.indexOf(m);
  return Math.round((Date.UTC(mi < 11 ? 2027 : 2026, mi, Number(d)) - CLOCK_UTC) / 86400000);
};
/** "Sat 19 Dec" → "19 Dec" */
export const shortDay = (s: string) => s.replace(/^\w+ /, "");

/* -------------------------- The story order -------------------------- */
/* PO-2048: a supplier moves the last of the olive fabric from Tue 22 to Mon 28 Dec. */
export const PO = {
  id: "PO-2048",
  buyer: "Northgate Apparel",
  style: "Utility jacket",
  qty: 18000,
  season: "SS27",
  factory: "Dhaka · Unit 3",
  lines: "Lines 5 to 7",
  supplier: "Alba Fabrics",
  contact: "Rashid",
  recordedBy: "Nadia",
  recordedAt: "09:41",
  fabric: "Shell fabric · olive twill",
  fabricShort: "4,000 m",
  fabricCover: 86,
  etaWas: day(22),
  etaNow: day(28),
  cuttingStops: day(22),
  line7: 74,
  exf: day(26),
  exfProj: day(2, 1, 2027),
  slip: 6,
  cutoff: day(29),
  etd: day(31),
  nextEtd: day(7, 1, 2027),
  route: "Chattogram → Hamburg",
} as const;

/* ------------------------------ Orders ------------------------------ */
export const STAGES = ["Cutting", "Sewing", "Finishing", "Packing"] as const;
export type Stages = [number, number, number, number];

export type Order = {
  id: string;
  buyer: string;
  style: string;
  qty: number;
  factory: string;
  exf: string; // promised ex-factory date
  proj?: string; // projected ex-factory date, Estimated, when it differs
  slip?: number; // projected slip in working days, Estimated
  stages: Stages; // % complete per stage
  status: Status;
  why: string;
  story?: boolean;
  /** The product passes its own count; the story counts from its fixed date. */
  left?: number;
  shipped?: boolean;
};

const STORY_ORDERS: Order[] = [
  { id: "PO-2048", buyer: PO.buyer, style: PO.style, qty: PO.qty, factory: PO.factory, exf: PO.exf, proj: PO.exfProj, slip: PO.slip, stages: [80, 72, 58, 35], status: "risk", story: true, why: `The last olive fabric is now promised for ${PO.etaNow}, and Line 7 is at 74% of plan.` },
  { id: "PO-2051", buyer: "Halden & Co", style: "Rib tee", qty: 32400, factory: "Gazipur · Unit 1", exf: day(29), stages: [100, 55, 40, 20], status: "ok", story: true, why: "On plan." },
  { id: "PO-2057", buyer: "Mareno", style: "Chino", qty: 18000, factory: "Chattogram · Unit 2", exf: day(28), stages: [100, 100, 96, 88], status: "ok", story: true, why: "Packing ahead of plan." },
  { id: "PO-2060", buyer: "Northgate Apparel", style: "Fleece zip", qty: 36000, factory: "Dhaka · Unit 3", exf: day(5, 1, 2027), stages: [90, 48, 30, 10], status: "ok", story: true, why: "On pace." },
  { id: "PO-2063", buyer: "Solstice", style: "Poplin shirt", qty: 24000, factory: "Gazipur · Unit 1", exf: day(13, 1, 2027), stages: [0, 0, 0, 0], status: "ok", story: true, why: "All trims received." },
  { id: "PO-2066", buyer: "Halden & Co", style: "Denim jacket", qty: 12600, factory: "Chattogram · Unit 2", exf: day(5, 1, 2027), stages: [70, 40, 10, 0], status: "warn", story: true, why: "Sewing is 20% behind plan." },
];

/* Fourteen background orders, as in the seed: on track, no story. */
const BG: [string, string, number, string, number, number, Stages][] = [
  ["Northgate Apparel", "Cargo trouser", 22000, "Dhaka · Unit 3", 9, 1, [60, 30, 12, 0]],
  ["Mareno", "Oxford shirt", 15000, "Chattogram · Unit 2", 30, 12, [100, 92, 80, 64]],
  ["Solstice", "Linen shirt", 9600, "Gazipur · Unit 1", 35, 12, [100, 66, 40, 18]],
  ["Halden & Co", "Crew sweatshirt", 27000, "Narayanganj · Unit 4", 33, 12, [100, 74, 52, 30]],
  ["Mareno", "Shorts", 30000, "Narayanganj · Unit 4", 11, 1, [72, 40, 16, 0]],
  ["Northgate Apparel", "Quilted vest", 14400, "Dhaka · Unit 3", 16, 1, [24, 0, 0, 0]],
  ["Solstice", "Polo", 38000, "Gazipur · Unit 1", 37, 12, [100, 70, 48, 22]],
  ["Halden & Co", "Jogger", 21000, "Narayanganj · Unit 4", 14, 1, [44, 18, 0, 0]],
  ["Mareno", "Overshirt", 11200, "Chattogram · Unit 2", 18, 1, [30, 0, 0, 0]],
  ["Northgate Apparel", "Rain shell", 16800, "Dhaka · Unit 3", 20, 1, [12, 0, 0, 0]],
  ["Solstice", "Dress", 8400, "Gazipur · Unit 1", 31, 12, [100, 96, 86, 70]],
  ["Halden & Co", "Hoodie", 25200, "Narayanganj · Unit 4", 23, 1, [8, 0, 0, 0]],
  ["Mareno", "Knit tee", 42000, "Chattogram · Unit 2", 9, 1, [80, 52, 30, 8]],
  ["Northgate Apparel", "Field jacket", 12000, "Dhaka · Unit 3", 27, 1, [0, 0, 0, 0]],
];

export const ORDERS: Order[] = [
  ...STORY_ORDERS,
  ...BG.map(([buyer, style, qty, factory, d, m, stages], i): Order => ({
    id: `PO-${2070 + i * 3}`,
    buyer,
    style,
    qty,
    factory,
    exf: day(d, m, m === 1 ? 2027 : 2026),
    stages,
    status: "ok",
    why: "On plan. Materials in house or confirmed.",
  })),
];

/* The four ways out, with the story's figures. */
export type Option = { id: string; t: string; cost: string; effect: string; possible: boolean };
export const OPTIONS: Option[] = [
  { id: "split", t: "Split the shipment", cost: "+$8,000 freight", effect: `15,500 pcs by sea on ${PO.etd}, 2,500 by air. Needs the letter of credit, packing and ${PO.buyer} to allow it.`, possible: true },
  { id: "air", t: "Air everything", cost: "+$57,600 freight", effect: `All 18,000 pcs fly once packed, ${PO.exfProj}: a week late, so ${PO.buyer} has to agree.`, possible: true },
  { id: "next", t: "Wait for the next vessel", cost: "No added freight", effect: `Sails ${PO.nextEtd}. Costs the same as the split if the buyer asks a 3.7% discount.`, possible: true },
  { id: "overtime", t: "Recover with overtime", cost: "Not possible", effect: `The missing fabric arrives too late for the ${PO.cutoff} cut-off.`, possible: false },
];

/* What each recorded delay is estimated to add, from running the projection
   without it. data.test.ts checks these and the figures below against the product. */
export const WHOSE = { buyer: 5, floor: 0, other: 1, without: day(27) } as const;

/* What PO-2048's cheapest split would add in freight if its factory closed for 1, 2, 3… working days. */
export const CLIFF = [0, 0, 0, 8000, 14400, 22080, 29760, 37440] as const;
/* Dhaka · Unit 3 at half output for 10 working days: days each order can lose, and would lose cut equally or protected. */
export const PROTECT = [
  { po: "PO-2048", buffer: 3, equal: 4, first: 0 },
  { po: "PO-2060", buffer: 7, equal: 5, first: 0 },
  { po: "PO-2070", buffer: 10, equal: 5, first: 6 },
  { po: "PO-2085", buffer: 15, equal: 5, first: 9 },
  { po: "PO-2097", buffer: 18, equal: 5, first: 10 },
  { po: "PO-2109", buffer: 24, equal: 3, first: 5 },
] as const;

/* Can we take it? 60,000 pieces at Dhaka · Unit 3, one line sewing 1,000 a day
   from 2 January: sewing load by week, as a percentage of normal hours. */
export type Check = { date: string; verdict: string; status: Status; note: string; weeks: { start: string; before: number; after: number }[] };
export const CHECK_QTY = 60000;
export const CHECKS: Check[] = [
  { date: day(11, 1, 2027), verdict: "Above the set limit", status: "risk", note: "Even 10 hours a day, the limit set here, does not fit it.", weeks: [{ start: "2 Jan", before: 27, after: 152 }] },
  { date: day(13, 1, 2027), verdict: "Only with overtime", status: "warn", note: "It fits, with overtime in the first week.", weeks: [{ start: "2 Jan", before: 27, after: 118 }, { start: "9 Jan", before: 17, after: 50 }] },
  { date: day(20, 1, 2027), verdict: "Yes, in normal hours", status: "ok", note: "The same order, a week later, with no overtime.", weeks: [{ start: "2 Jan", before: 27, after: 76 }, { start: "9 Jan", before: 17, after: 73 }, { start: "16 Jan", before: 7, after: 26 }] },
];

/* What late orders cost: six months of the sample's shipped orders, in dollars. */
export const LATE = { shipped: 59, rescued: 10, total: 153440, factory: 66960, agreed: 38420, refused: 24300, neverRaised: 23760, wages: 1128 } as const;

/* ---------------------------- Floor and supply ---------------------------- */
/* Dhaka · Unit 3, the factory in the story: output against plan as the floor reports it. */
export const LINES = [
  { id: "L1", order: "PO-2060", pace: 101, status: "ok" as Status },
  { id: "L2", order: "PO-2060", pace: 98, status: "ok" as Status },
  { id: "L3", order: "PO-2060", pace: 96, status: "ok" as Status },
  { id: "L4", order: "PO-2070", pace: 99, status: "ok" as Status },
  { id: "L5", order: "PO-2048", pace: 97, status: "ok" as Status },
  { id: "L6", order: "PO-2048", pace: 93, status: "ok" as Status },
  { id: "L7", order: "PO-2048", pace: PO.line7, status: "risk" as Status },
  { id: "L8", order: "PO-2060", pace: 100, status: "ok" as Status },
];

export const MATERIALS = [
  { name: PO.fabric, order: "PO-2048", have: 71, eta: `${PO.etaWas} → ${PO.etaNow}`, status: "risk" as Status, note: `−${PO.fabricShort}` },
  { name: "Interlining", order: "PO-2048", have: 100, eta: "In house", status: "ok" as Status, note: "Covered" },
  { name: "Rib knit · navy", order: "PO-2051", have: 100, eta: "In house", status: "ok" as Status, note: "Covered" },
  { name: "Denim 12 oz · indigo", order: "PO-2066", have: 92, eta: day(27), status: "warn" as Status, note: "−1,800 m" },
  { name: "Buttons and labels", order: "PO-2063", have: 100, eta: "In house", status: "ok" as Status, note: "Covered" },
];

/* Ex-factory, cargo cut-off and ETD are three different dates, in that order. */
export type Shipment = { po: string; route: string; exf: string; cutoff: string; etd: string; status: Status; note?: string };
export const SHIPMENTS: Shipment[] = [
  { po: "PO-2048", route: "CGP → HAM", exf: PO.exf, cutoff: PO.cutoff, etd: PO.etd, status: "risk", note: `Projected ex-factory ${PO.exfProj} misses the cut-off` },
  { po: "PO-2057", route: "CGP → RTM", exf: day(28), cutoff: day(29), etd: day(31), status: "ok" },
  { po: "PO-2051", route: "CGP → FXT", exf: day(29), cutoff: day(30), etd: day(3, 1, 2027), status: "ok" },
  { po: "PO-2066", route: "CGP → HAM", exf: day(5, 1, 2027), cutoff: day(6, 1, 2027), etd: day(9, 1, 2027), status: "warn", note: "Sewing is behind plan" },
];

export type Exception = { id: string; po: string; title: string; detail: string; status: Status };
export const EXCEPTIONS: Exception[] = [
  { id: "x1", po: "PO-2048", title: "Fabric promise moved later", detail: `Alba Fabrics now promises the last ${PO.fabricShort} for ${PO.etaNow}. The booked vessel will be missed.`, status: "risk" },
  { id: "x3", po: "PO-2066", title: "Sewing behind plan", detail: "5,040 of 6,300 pieces planned to date.", status: "warn" },
];

export type Change = { t: string; text: string; po: string; status: Status };
export const CHANGES: Change[] = [
  { t: "09:41", text: `Fabric promise moved ${PO.etaWas} → ${PO.etaNow} · recorded by ${PO.recordedBy}`, po: "PO-2048", status: "risk" },
  { t: "20 Dec", text: "Line 7 output 74% of plan", po: "PO-2048", status: "warn" },
  { t: "20 Dec", text: "Sewing 20% behind plan", po: "PO-2066", status: "warn" },
  { t: "12 Dec", text: "10,000 m of olive twill received into store", po: "PO-2048", status: "ok" },
];

/* Orders sorted so the ones about to move sit at the top. */
const RANK: Record<Status, number> = { risk: 0, warn: 1, ok: 2 };
export const byUrgency = (a: Order, b: Order) => RANK[a.status] - RANK[b.status] || (b.slip ?? 0) - (a.slip ?? 0) || Number(!!b.story) - Number(!!a.story);
