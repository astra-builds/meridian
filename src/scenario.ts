/* Derives what each persona sees from the sample data plus what has happened
   in this session (confirmed proposals, decisions). In /app this scoping moves
   into the API query and DTO redaction (CLAUDE.md, invariant 7); here the UI
   mirrors it so the buyer view never shows another buyer's business. */
import { CHANGES, Change, EXCEPTIONS, Exception, LINES, MATERIALS, MESSAGES, Message, OPTIONS, ORDERS, Order, PO, SHIPMENTS, Shipment, Status } from "./data";

export type Persona = "manager" | "merch" | "supervisor" | "buyer";
export type View = "overview" | "orders" | "network" | "inbox" | "exceptions";

export const PERSONAS: { id: Persona; name: string; q: string; views: View[] }[] = [
  { id: "merch", name: "Merchandiser", q: "What is waiting on me?", views: ["overview", "orders", "inbox", "exceptions", "network"] },
  { id: "manager", name: "Manager", q: "Where is the business exposed?", views: ["overview", "orders", "exceptions", "network", "inbox"] },
  { id: "supervisor", name: "Supervisor", q: "What needs attention on the floor?", views: ["overview", "orders", "exceptions"] },
  { id: "buyer", name: "Buyer", q: "Will my order arrive when promised?", views: ["overview", "orders"] },
];

export const BUYER_SCOPE = "Northgate Apparel";
export const SUPERVISOR_SCOPE = "Dhaka · Unit 3";

/* Action states from the glossary: draft → pending_approval → approved → executed. */
export type Decision = { option: string; state: "pending_approval" | "approved" | "executed"; by: string; at: string; approvedBy?: string; approvedAt?: string };
export type World = { confirmed: Record<string, string>; decisions: Record<string, Decision> };

export const optionOf = (po: string, d?: Decision) => (d ? OPTIONS[po]?.list.find((o) => o.id === d.option) : undefined);

function deriveOrders(w: World): Order[] {
  const fabricConfirmed = !!w.confirmed.m1;
  return ORDERS.map((o) => {
    let x = o;
    if (o.id === PO.id && !fabricConfirmed) {
      x = { ...o, status: "warn", proj: undefined, slip: undefined, why: `Line 7 is at 74% of plan. Ex-factory holds if the fabric arrives ${PO.etaWas}.` };
    }
    const d = w.decisions[o.id];
    const opt = optionOf(o.id, d);
    if (d?.state === "executed" && opt) {
      const settled = opt.meets === "yes" && o.id !== PO.id;
      x = { ...x, status: settled ? "ok" : "warn", proj: opt.proj ?? x.proj, slip: undefined, why: opt.effect };
    }
    return x;
  });
}

export type Scope = {
  orders: Order[];
  exceptions: (Exception & { decision?: Decision })[];
  messages: Message[];
  materials: typeof MATERIALS;
  shipments: Shipment[];
  lines: typeof LINES;
  changes: Change[];
  updates: { t: string; po: string; text: string }[];
  canApprove: boolean;
  canAct: boolean;
  showCosts: boolean;
  pendingProposals: number;
};

export function visibleTo(p: Persona, w: World): Scope {
  const fabric = !!w.confirmed.m1;
  const orders = deriveOrders(w);

  const exceptions = EXCEPTIONS.filter((e) => e.id !== "x1" || fabric)
    .filter((e) => w.decisions[e.po]?.state !== "executed")
    .map((e) => ({ ...e, decision: w.decisions[e.po] }));

  const materials = MATERIALS.map((m) =>
    m.order === PO.id && m.status === "risk" && !fabric ? { ...m, eta: PO.etaWas, status: "warn" as Status, note: `−${PO.fabricShort} due ${PO.etaWas}` } : m,
  );

  const shipments = SHIPMENTS.map((s) => {
    if (s.po !== PO.id) return { ...s, status: w.decisions[s.po]?.state === "executed" ? ("ok" as Status) : s.status };
    if (!fabric) return { ...s, status: "warn" as Status, note: "Line 7 at 74% of plan" };
    const opt = optionOf(s.po, w.decisions[s.po]);
    if (w.decisions[s.po]?.state === "executed" && opt) return { ...s, exf: opt.proj ?? s.exf, status: "warn" as Status, note: opt.effect };
    return s;
  });

  const changes: Change[] = CHANGES.filter((c) => !(c.po === PO.id && c.t === "09:43")).slice();
  if (fabric) changes.unshift({ t: w.confirmed.m1, text: `Fabric ETA moved ${PO.etaWas} → ${PO.etaNow} · confirmed`, po: PO.id, status: "risk" });
  const updates: Scope["updates"] = [];
  for (const [po, d] of Object.entries(w.decisions)) {
    const opt = optionOf(po, d);
    if (!opt) continue;
    if (d.state === "pending_approval") changes.unshift({ t: d.at, text: `${opt.t} sent for approval`, po, status: "warn" });
    if (d.approvedAt) changes.unshift({ t: d.approvedAt, text: `${opt.t} approved by ${d.approvedBy}`, po, status: "ok" });
    if (d.state === "executed") updates.push({ t: d.approvedAt ?? d.at, po, text: opt.buyerNote });
  }
  changes.sort((a, b) => (a.t < b.t ? 1 : a.t > b.t ? -1 : 0));

  const all: Scope = {
    orders,
    exceptions,
    messages: MESSAGES,
    materials,
    shipments,
    lines: LINES,
    changes,
    updates,
    canApprove: p === "manager",
    canAct: p === "manager" || p === "merch",
    showCosts: p !== "buyer",
    pendingProposals: MESSAGES.filter((m) => !m.confirmedAt && !w.confirmed[m.id]).length,
  };

  if (p === "buyer") {
    const mine = new Set(orders.filter((o) => o.buyer === BUYER_SCOPE).map((o) => o.id));
    // Buyers see approved status: an order changes for them only once the factory shares an approved update.
    const shared = (o: Order): Order => {
      const d = w.decisions[o.id];
      const opt = optionOf(o.id, d);
      return d?.state === "executed" && opt ? { ...o, status: "warn", proj: opt.proj, slip: undefined, why: opt.buyerNote } : { ...o, status: "ok", proj: undefined, slip: undefined, why: "On plan." };
    };
    return {
      ...all,
      orders: orders.filter((o) => mine.has(o.id)).map(shared),
      exceptions: [],
      messages: [],
      materials: [],
      lines: [],
      changes: [],
      shipments: shipments.filter((s) => mine.has(s.po)).map((s) => ({ ...s, note: undefined, status: (w.decisions[s.po]?.state === "executed" ? "warn" : "ok") as Status })),
      updates: updates.filter((u) => mine.has(u.po)),
      pendingProposals: 0,
    };
  }
  if (p === "supervisor") {
    const unit = new Set(orders.filter((o) => o.factory === SUPERVISOR_SCOPE).map((o) => o.id));
    return {
      ...all,
      orders: orders.filter((o) => unit.has(o.id)),
      exceptions: exceptions.filter((e) => unit.has(e.po)),
      messages: [],
      materials: materials.filter((m) => unit.has(m.order)),
      shipments: shipments.filter((s) => unit.has(s.po)),
      changes: changes.filter((c) => unit.has(c.po)),
      updates: [],
      showCosts: false,
      pendingProposals: 0,
    };
  }
  return all;
}

/* Orders sorted so the ones about to move sit at the top. */
const RANK: Record<Status, number> = { risk: 0, warn: 1, ok: 2 };
export const byUrgency = (a: Order, b: Order) => RANK[a.status] - RANK[b.status] || (b.slip ?? 0) - (a.slip ?? 0) || Number(!!b.story) - Number(!!a.story);
