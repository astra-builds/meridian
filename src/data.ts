/* Sample data for the prototype. One scenario, one place: the story sections
   and the Command Center both read from here. Every date derives from the demo
   clock (CLAUDE.md, invariant 9). Figures are illustrative; check them with a
   merchandiser before the demo. */

export type Status = "ok" | "warn" | "risk";

export const STATUS_LABEL: Record<Status, string> = { ok: "On track", warn: "Watch", risk: "At risk" };
export const STATUS_COLOR: Record<Status, string> = { ok: "#7fae84", warn: "#f09a4d", risk: "#ef5a43" };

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
export const clockAt = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/* -------------------------- The story order -------------------------- */
/* PO-2048: one WhatsApp message moves a fabric delivery by two days. */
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
  message: "Sir, remaining fabric Thursday.",
  msgAt: "09:41",
  fabric: "Shell fabric · olive twill",
  fabricShort: "4,000 m",
  fabricCover: 86,
  etaWas: day(22),
  etaNow: day(24),
  cuttingStops: day(22),
  line7: 74,
  exf: day(26),
  exfProj: day(30),
  slip: 4,
  cutoff: day(29),
  etd: day(31),
  nextEtd: day(38),
  route: "Chattogram → Hamburg",
  assumes: `Assumes the fabric arrives ${day(24)} and Line 7 stays at 74% of plan.`,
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
  slip?: number; // projected slip in days, Estimated
  stages: Stages; // % complete per stage
  status: Status;
  why: string;
  story?: boolean;
};

const STORY_ORDERS: Order[] = [
  { id: "PO-2048", buyer: PO.buyer, style: PO.style, qty: PO.qty, factory: PO.factory, exf: PO.exf, proj: PO.exfProj, slip: PO.slip, stages: [80, 72, 58, 35], status: "risk", story: true, why: `Fabric now due ${PO.etaNow}. Cutting stops ${PO.cuttingStops}, and Line 7 is at 74% of plan.` },
  { id: "PO-2051", buyer: "Halden & Co", style: "Rib tee", qty: 32400, factory: "Gazipur · Unit 1", exf: day(29), stages: [100, 55, 40, 20], status: "warn", story: true, why: "Buyer's fit comment has waited 26 h. Sewing on 3 lines waits for the reply." },
  { id: "PO-2057", buyer: "Mareno", style: "Chino", qty: 18000, factory: "Chattogram · Unit 2", exf: day(28), stages: [100, 100, 96, 88], status: "ok", story: true, why: `Packing ahead of plan. Final inspection ${day(26)}.` },
  { id: "PO-2060", buyer: "Northgate Apparel", style: "Fleece zip", qty: 36000, factory: "Dhaka · Unit 3", exf: day(36), stages: [90, 48, 30, 10], status: "ok", story: true, why: "On pace. Shares Unit 3 with PO-2048 and has 3 days of buffer." },
  { id: "PO-2063", buyer: "Solstice", style: "Poplin shirt", qty: 24000, factory: "Gazipur · Unit 1", exf: day(13, 1, 2027), stages: [0, 0, 0, 0], status: "ok", story: true, why: `Cutting starts ${day(22)}. All trims received.` },
  { id: "PO-2066", buyer: "Halden & Co", style: "Denim jacket", qty: 12600, factory: "Chattogram · Unit 2", exf: day(36), stages: [70, 40, 10, 0], status: "warn", story: true, why: "Pearl Laundry's dryer is down for 2 to 3 days. Washing buffer drops to 1 day or less." },
];

/* Fourteen background orders, as in the seed plan: on track, no story. */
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

/* Order-level detail for the six story orders. Reasons and the projection
   are kept apart (CLAUDE.md, invariant 5): a projection is a result. */
export type Reason = { text: string; src: string };
export const REASONS: Record<string, Reason[]> = {
  "PO-2048": [
    { text: `Alba Fabrics moved the remaining ${PO.fabricShort} from ${PO.etaWas} to ${PO.etaNow}`, src: `WhatsApp · Rashid · ${PO.msgAt}` },
    { text: `Cutting stops ${PO.cuttingStops} when the fabric in house runs out`, src: "Store report · 08:30" },
    { text: "Line 7 is at 74% of plan for the third day", src: "Line report · Supervisor · 09:12" },
  ],
  "PO-2051": [
    { text: "Anika's fit comment has waited 26 h for a reply", src: "Email · Sun 13 Dec · 07:40" },
    { text: "Sewing on 3 lines waits for the fit confirmation", src: "Production plan" },
  ],
  "PO-2066": [
    { text: "Pearl Laundry's dryer is down for 2 to 3 days", src: "WhatsApp · Imran · 08:55" },
    { text: "Washing had 3 days of buffer before ex-factory", src: "Production plan" },
  ],
  "PO-2057": [{ text: `Packing ahead of plan. Final inspection booked for ${day(26)}`, src: "QC calendar" }],
  "PO-2060": [{ text: "Cutting complete for 8 of 9 sizes. Shares Unit 3 with PO-2048", src: "Cutting report · 07:44" }],
  "PO-2063": [{ text: `All trims received. Cutting starts ${day(22)}`, src: "Store report · 08:05" }],
};

/* Mitigation options with their calculated effect (glossary: overtime, split
   shipment, extension request). Costs are Estimated. */
export type Option = { id: string; t: string; detail: string; cost: string; effect: string; meets: "yes" | "part" | "no"; done: string[]; proj?: string; buyerNote: string };
export const OPTIONS: Record<string, { approval: boolean; list: Option[] }> = {
  "PO-2048": {
    approval: true,
    list: [
      { id: "overtime", t: "Overtime", detail: `2 h a day on Lines 5 to 8 from ${day(24)} to ${day(28)}. Line 8 moves over from PO-2060.`, cost: "≈ $1,600", effect: `Ex-factory ${day(28)}. Makes the ${PO.cutoff} cut-off. PO-2060 keeps 2 days of buffer.`, meets: "yes", proj: day(28), done: [`Overtime booked · Lines 5 to 8 · ${day(24)} to ${day(28)}`, `Line 8 moves from PO-2060 on ${day(24)}`, `Northgate told: ex-factory ${day(28)}, same vessel ${PO.etd}`], buyerNote: `Ex-factory moves to ${day(28)}. Your goods stay on the ${PO.etd} vessel.` },
      { id: "split", t: "Split shipment", detail: `14,400 pcs sail ${PO.etd} as booked. The last 3,600 pcs follow on ${PO.nextEtd}.`, cost: "≈ $900 · extra freight and documents", effect: "80% on time, 20% one week late. Needs Northgate's agreement.", meets: "part", done: ["Split shipment request sent to Northgate", `Second booking drafted for ${PO.nextEtd}`], buyerNote: "Request: ship 80% on time and 20% one week later. Please reply." },
      { id: "extension", t: "Extension request", detail: `Ask Northgate to move ex-factory to ${PO.exfProj}. The order sails ${PO.nextEtd}.`, cost: "No direct cost · buyer may claim a late-delivery discount", effect: "Whole order one week late. Needs Northgate's agreement.", meets: "no", done: ["Extension request sent to Northgate"], buyerNote: `Request: move ex-factory to ${PO.exfProj}. Please reply.` },
    ],
  },
  "PO-2051": {
    approval: false,
    list: [
      { id: "reply", t: "Send the reply from the template", detail: "Confirms the fit change is in sample 3.", cost: "No cost", effect: `Sewing starts on 3 lines ${day(22)}.`, meets: "yes", done: ["Reply sent to Anika · fit change in sample 3", `Sewing release planned for ${day(22)}`], buyerNote: "Fit change confirmed in sample 3." },
      { id: "call", t: "Call Anika, then log the call", detail: "Faster if she picks up. The call note goes on the order.", cost: "No cost", effect: `Same, if she confirms today.`, meets: "yes", done: ["Call logged on PO-2051"], buyerNote: "Fit change confirmed by phone." },
    ],
  },
  "PO-2066": {
    approval: true,
    list: [
      { id: "laundry", t: "Send 2 days of washing to a second laundry", detail: "Narayanganj laundry has capacity on 20 to 21 Dec.", cost: "≈ $900", effect: "Washing buffer back to 3 days.", meets: "yes", done: ["Washing for 2 days booked at the Narayanganj laundry"], buyerNote: "No change to your ex-factory date." },
      { id: "extension", t: "Extension request", detail: `Keep Pearl Laundry and ask Halden & Co to move ex-factory to ${day(38)}.`, cost: "No direct cost · buyer may claim a discount", effect: `Ex-factory ${day(38)}, 2 days late.`, meets: "no", proj: day(38), done: ["Extension request sent to Halden & Co"], buyerNote: `Request: move ex-factory to ${day(38)}. Please reply.` },
    ],
  },
};

/* ---------------------------- Floor and supply ---------------------------- */
/* Dhaka · Unit 3, the factory in the story: output against plan as supervisors report it. */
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
  { name: PO.fabric, order: "PO-2048", have: PO.fabricCover, eta: `${PO.etaWas} → ${PO.etaNow}`, status: "risk" as Status, note: `−${PO.fabricShort}` },
  { name: "Interlining", order: "PO-2048", have: 100, eta: "In house", status: "ok" as Status, note: "Covered" },
  { name: "Rib knit · navy", order: "PO-2051", have: 100, eta: "In house", status: "ok" as Status, note: "Covered" },
  { name: "Denim 12 oz · indigo", order: "PO-2066", have: 92, eta: day(27), status: "warn" as Status, note: "−1,800 m" },
  { name: "Buttons and labels", order: "PO-2063", have: 100, eta: "Received 08:05", status: "ok" as Status, note: "Covered" },
];

/* Ex-factory, cargo cut-off and ETD are three different dates, in that order. */
export type Shipment = { po: string; route: string; exf: string; cutoff: string; etd: string; status: Status; note?: string };
export const SHIPMENTS: Shipment[] = [
  { po: "PO-2048", route: "CGP → HAM", exf: PO.exf, cutoff: PO.cutoff, etd: PO.etd, status: "risk", note: `Projected ex-factory ${PO.exfProj} misses the cut-off` },
  { po: "PO-2057", route: "CGP → RTM", exf: day(28), cutoff: day(29), etd: day(31), status: "ok" },
  { po: "PO-2051", route: "CGP → FXT", exf: day(29), cutoff: day(30), etd: day(34), status: "warn", note: "Sewing release waits for the buyer's reply" },
  { po: "PO-2060", route: "CGP → HAM", exf: day(36), cutoff: day(37), etd: day(9, 1, 2027), status: "ok" },
  { po: "PO-2066", route: "CGP → HAM", exf: day(36), cutoff: day(37), etd: day(9, 1, 2027), status: "warn", note: "Washing buffer at 1 day or less" },
];

/* ask: the next step in plain words, for the "Needs you today" list. due: why it can't wait. */
export type Exception = { id: string; po: string; title: string; detail: string; status: Status; owner: string; ask: string; due: string };
export const EXCEPTIONS: Exception[] = [
  { id: "x1", po: "PO-2048", title: "Fabric arrives two days late", detail: `Alba Fabrics moved the last ${PO.fabricShort} to ${PO.etaNow}. Cutting stops ${PO.cuttingStops}.`, status: "risk", owner: "Merchandiser", ask: "Choose a recovery plan", due: `Cutting stops ${PO.cuttingStops}` },
  { id: "x2", po: "PO-2051", title: "Buyer comment waiting 26 h", detail: "Anika asked to confirm the fit change in sample 3. Sewing on 3 lines waits for the reply.", status: "warn", owner: "Merchandiser", ask: "Reply to Anika at Halden & Co", due: "Waiting 26 h" },
  { id: "x3", po: "PO-2066", title: "Washing capacity short", detail: "Pearl Laundry's dryer is down for 2 to 3 days. Washing buffer drops to 1 day or less.", status: "warn", owner: "Factory", ask: "Find washing capacity", due: "Buffer down to 1 day" },
];

export type Change = { t: string; text: string; po: string; status: Status };
export const CHANGES: Change[] = [
  { t: "09:43", text: `Fabric ETA moved ${PO.etaWas} → ${PO.etaNow} · confirmed`, po: "PO-2048", status: "risk" },
  { t: "09:12", text: "Line 7 output 74% of plan", po: "PO-2048", status: "warn" },
  { t: "09:02", text: "Pearl Laundry dryer down · confirmed", po: "PO-2066", status: "warn" },
  { t: "08:50", text: `Final inspection booked for ${day(26)}`, po: "PO-2057", status: "ok" },
  { t: "08:05", text: "Trims received in full · confirmed", po: "PO-2063", status: "ok" },
  { t: "07:44", text: "Cutting complete · 8 of 9 sizes", po: "PO-2060", status: "ok" },
];

/* Inbox. A message is evidence: it changes an order only through a proposal
   that a person confirms (CLAUDE.md, invariant 3). */
export type Message = { id: string; from: string; ch: string; via: string; t: string; text: string; po: string; fields: [string, string][]; effect?: string; confirmedAt?: string };
export const MESSAGES: Message[] = [
  {
    id: "m1",
    from: `${PO.contact} · ${PO.supplier}`,
    ch: "Supplier",
    via: "WhatsApp",
    t: PO.msgAt,
    text: PO.message,
    po: "PO-2048",
    fields: [
      ["Category", "Material delay"],
      ["Order", `${PO.id} · ${PO.fabric.toLowerCase()}`],
      ["New ETA", `${PO.etaNow} (was ${PO.etaWas})`],
    ],
    effect: `If confirmed: cutting stops ${PO.cuttingStops} and ex-factory is projected at ${PO.exfProj}, +${PO.slip} days. Estimated.`,
  },
  { id: "m2", from: "Imran · Pearl Laundry", ch: "Supplier", via: "WhatsApp", t: "08:55", text: "Our dryer is down. Back in two days, maybe three.", po: "PO-2066", fields: [["Category", "Capacity loss"], ["Order", "PO-2066 · garment wash"], ["Delay", "2 to 3 days"]], confirmedAt: "09:02" },
  { id: "m3", from: "Anika · Halden & Co", ch: "Buyer", via: "Email", t: "Sun 07:40", text: "Please confirm the fit change is in the next sample.", po: "PO-2051", fields: [["Category", "Buyer request"], ["Order", "PO-2051 · sample 3"], ["Waiting", "26 h without a reply"]], confirmedAt: "Sun 08:10" },
  { id: "m4", from: "Karim · Kumo Trims", ch: "Supplier", via: "WhatsApp", t: "07:52", text: "Buttons and labels for the Solstice shirts are in your store. Gate pass 1187.", po: "PO-2063", fields: [["Category", "Trims received"], ["Order", "PO-2063 · buttons and labels"], ["Quantity", "Full"]], confirmedAt: "08:05" },
];

/* Orders sorted so the ones about to move sit at the top. */
const RANK: Record<Status, number> = { risk: 0, warn: 1, ok: 2 };
export const byUrgency = (a: Order, b: Order) => RANK[a.status] - RANK[b.status] || (b.slip ?? 0) - (a.slip ?? 0) || Number(!!b.story) - Number(!!a.story);
