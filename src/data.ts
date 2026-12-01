export type Status = "ok" | "warn" | "risk";

export const STATUS_LABEL: Record<Status, string> = { ok: "On track", warn: "Warning", risk: "At risk" };
export const STATUS_COLOR: Record<Status, string> = { ok: "#7fae84", warn: "#f09a4d", risk: "#ef5a43" };

export type Order = {
  id: string;
  buyer: string;
  style: string;
  qty: number;
  factory: string;
  due: string;
  progress: number;
  status: Status;
  risk: number;
  why: string;
};

export const ORDERS: Order[] = [
  { id: "PO-2048", buyer: "Northgate Apparel", style: "Utility jacket", qty: 50000, factory: "Dhaka · Unit 3", due: "14 Mar", progress: 62, status: "risk", risk: 87, why: "Fabric shortage and a moved supplier ETA put the 14 Mar shipment 4 days late." },
  { id: "PO-2051", buyer: "Halden & Co", style: "Rib tee", qty: 32400, factory: "Gazipur · Unit 1", due: "18 Mar", progress: 78, status: "warn", risk: 46, why: "Buyer comment on fit unanswered for 26 hours. Approval gates sewing start on 3 lines." },
  { id: "PO-2057", buyer: "Mareno", style: "Chino", qty: 18000, factory: "Chattogram · Unit 2", due: "22 Mar", progress: 91, status: "ok", risk: 12, why: "Packing ahead of plan. Inspection booked for 19 Mar." },
  { id: "PO-2060", buyer: "Northgate Apparel", style: "Fleece zip", qty: 64800, factory: "Dhaka · Unit 3", due: "29 Mar", progress: 34, status: "ok", risk: 21, why: "On pace. Shares Unit 3 capacity with PO-2048 — watch if recovery plan adds overtime." },
  { id: "PO-2063", buyer: "Solstice", style: "Poplin shirt", qty: 24000, factory: "Gazipur · Unit 1", due: "02 Apr", progress: 18, status: "ok", risk: 15, why: "Cutting begins Monday. All trims received." },
  { id: "PO-2066", buyer: "Halden & Co", style: "Denim jacket", qty: 12600, factory: "Chattogram · Unit 2", due: "05 Apr", progress: 9, status: "warn", risk: 38, why: "Wash capacity gap of 2 days in week 12 at the contracted laundry." },
];

export const LINES = [
  { id: "L1", order: "PO-2057", pace: 104, status: "ok" as Status },
  { id: "L2", order: "PO-2057", pace: 99, status: "ok" as Status },
  { id: "L3", order: "PO-2060", pace: 96, status: "ok" as Status },
  { id: "L4", order: "PO-2060", pace: 101, status: "ok" as Status },
  { id: "L5", order: "PO-2051", pace: 88, status: "warn" as Status },
  { id: "L6", order: "PO-2051", pace: 92, status: "ok" as Status },
  { id: "L7", order: "PO-2048", pace: 74, status: "risk" as Status },
  { id: "L8", order: "PO-2063", pace: 97, status: "ok" as Status },
];

export const MATERIALS = [
  { name: "Shell fabric · olive twill", order: "PO-2048", have: 61, eta: "Wed 12 → Wed 14", status: "risk" as Status, note: "−3,200 m" },
  { name: "Rib knit · navy", order: "PO-2051", have: 92, eta: "In house", status: "ok" as Status, note: "ok" },
  { name: "Zippers YKK 5C", order: "PO-2060", have: 100, eta: "In house", status: "ok" as Status, note: "ok" },
  { name: "Denim 12oz · indigo", order: "PO-2066", have: 78, eta: "Mon 17", status: "warn" as Status, note: "−1,100 m" },
  { name: "Interlining", order: "PO-2048", have: 100, eta: "In house", status: "ok" as Status, note: "ok" },
];

export const SHIPMENTS = [
  { po: "PO-2048", route: "CGP → HAM", etd: "14 Mar", proj: "18 Mar", status: "risk" as Status },
  { po: "PO-2051", route: "CGP → FXT", etd: "18 Mar", proj: "18 Mar", status: "warn" as Status },
  { po: "PO-2057", route: "CGP → RTM", etd: "22 Mar", proj: "21 Mar", status: "ok" as Status },
  { po: "PO-2060", route: "CGP → HAM", etd: "29 Mar", proj: "29 Mar", status: "ok" as Status },
];

export const EXCEPTIONS = [
  { id: "x1", po: "PO-2048", title: "Fabric shortage · 3,200 m", detail: "Supplier ETA moved to Wed 14. Line 7 stops cutting Mon.", status: "risk" as Status, owner: "Merchandiser" },
  { id: "x2", po: "PO-2051", title: "Buyer comment unanswered", detail: "Fit comment waiting 26 h. Sewing start gated on 3 lines.", status: "warn" as Status, owner: "Merchandiser" },
  { id: "x3", po: "PO-2066", title: "Wash capacity gap", detail: "2-day shortfall at contracted laundry in week 12.", status: "warn" as Status, owner: "Factory" },
];

export const CHANGES = [
  { t: "09:41", text: "Supplier ETA moved Mon 12 → Wed 14", po: "PO-2048", status: "risk" as Status },
  { t: "09:12", text: "Line 7 output 74% of plan", po: "PO-2048", status: "warn" as Status },
  { t: "08:50", text: "Inspection booked for 19 Mar", po: "PO-2057", status: "ok" as Status },
  { t: "08:27", text: "Buyer comment received · fit", po: "PO-2051", status: "warn" as Status },
  { t: "08:05", text: "Trims received in full", po: "PO-2063", status: "ok" as Status },
  { t: "07:44", text: "Cutting complete · 8 of 9 sizes", po: "PO-2060", status: "ok" as Status },
];

export const LIVE_CHANGES = [
  "Booking cut-off moved to 11 Mar",
  "Line 3 output 101% of plan",
  "QC pass · lot 14 · AQL 2.5",
  "Supplier invoice matched",
  "Buyer approved lab dip",
  "Overtime request raised · Unit 3",
];

export const MESSAGES = [
  { id: "m1", from: "Rashid · Alba Fabrics", channel: "Supplier", text: "The remaining fabric will arrive Wednesday.", po: "PO-2048", out: ["Material shortage", "ETA change · Mon 12 → Wed 14", "Shipment risk · +4 days"] },
  { id: "m2", from: "Imran · Pearl Laundry", channel: "Supplier", text: "Our dryer is down. Back in two days, maybe three.", po: "PO-2066", out: ["Capacity loss", "Wash delay · 2–3 days", "Schedule risk · wk 12"] },
  { id: "m3", from: "Anika · Halden & Co", channel: "Buyer", text: "Please confirm the fit change is in the next sample.", po: "PO-2051", out: ["Buyer request", "Approval pending · 26 h", "Sewing gate · 3 lines"] },
];
