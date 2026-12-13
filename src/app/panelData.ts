/* Turns the records into the rows the shared read panels draw. */
import type { Change, Shipment, Status } from "../data";
import type { NetworkGraph } from "../components/panels";
import { calendarOf } from "../../server/domain/calendar.js";
import { dayName, num } from "../../server/domain/format.js";
import { effectiveReports } from "../../server/domain/progress.js";
import type { Persona } from "../../server/domain/permissions.js";
import type { Rows } from "../../server/domain/rows.js";
import type { Item } from "./world";

export function shipmentsOf(rows: Rows, items: Item[], today: string): Shipment[] {
  return [...items]
    .filter((i) => i.status !== "ok" || i.order.exFactoryDate <= calendarOf(rows).addWorkingDays(today, 10))
    .flatMap((i) => {
      const s = rows.shipments.find((x) => x.orderId === i.order.id);
      if (!s) return [];
      const late = i.options.needed;
      return [{ po: i.po, route: s.route, exf: dayName(i.order.exFactoryDate), cutoff: dayName(s.bookingCutoff), etd: dayName(s.etd), status: i.status, note: late ? "Projected to miss what is booked" : s.restQty && s.restBy ? `${num(s.restQty)} of these fly by ${dayName(s.restBy)}` : undefined }];
    });
}

/** Sewing lines of one factory on the last working day, against their share of the plan. */
export function linesOf(rows: Rows, items: Item[], persona: Persona, today: string) {
  /* A manager sees the factory of the most urgent order. */
  const factory = persona.factoryId ?? items[0]?.order.factoryId;
  const day = calendarOf(rows).addWorkingDays(today, -1);
  const seen = new Set<string>();
  const lines = items
    .filter((i) => i.order.factoryId === factory)
    .sort((a, b) => a.po.localeCompare(b.po))
    .flatMap((i) => {
      const reports = effectiveReports(rows.productionReports.filter((r) => r.orderId === i.order.id && r.stage === "sewing"));
      const last = reports.filter((r) => r.reportDate === day);
      const share = rows.orderStages.find((s) => s.orderId === i.order.id && s.stage === "sewing")!.dailyPlan / Math.max(1, last.length);
      return last.flatMap((r) => {
        if (seen.has(r.lineId)) return [];
        seen.add(r.lineId);
        const pace = Math.round((r.good / share) * 100);
        const status: Status = pace < 85 ? "risk" : pace < 92 ? "warn" : "ok";
        return [{ id: rows.lines.find((l) => l.id === r.lineId)?.name.replace(/^Line /, "L") ?? "?", order: i.po, pace, status }];
      });
    })
    .sort((a, b) => a.id.localeCompare(b.id));
  return { lines, unit: rows.factories.find((f) => f.id === factory)?.name ?? "No factory", when: `Reported ${dayName(day).replace(/^\w+ /, "")}` };
}

export function materialRowsOf(rows: Rows, items: Item[]) {
  return items
    .flatMap((i) => i.health.materials.map((m) => ({ i, m })))
    .filter(({ m }) => m.outstanding > 0)
    .sort((a, b) => b.m.shortByNeedBy - a.m.shortByNeedBy || a.m.needBy.localeCompare(b.m.needBy))
    .slice(0, 5)
    .map(({ i, m }) => ({
      name: `${m.item}${m.colour ? ` · ${m.colour.toLowerCase()}` : ""} · ${rows.suppliers.find((s) => s.id === m.supplierId)!.name}`,
      order: i.po,
      have: Math.round((Math.min(m.received, m.required) / m.required) * 100),
      eta: m.outstanding === 0 ? "In house" : m.coveredBy ? `Promised ${dayName(m.coveredBy)}` : "Nothing promised",
      status: (m.shortByNeedBy > 0 ? "risk" : m.outstanding > 0 ? "warn" : "ok") as Status,
      note: m.outstanding > 0 ? `−${num(m.outstanding)} ${m.unit}` : "Covered",
    }));
}

const RANK: Record<Status, number> = { ok: 0, warn: 1, risk: 2 };

/** Who supplies which factory, and which factory sells to whom, coloured by the worst case on each link. */
export function networkOf(rows: Rows, items: Item[]): NetworkGraph {
  /* Kept in record order, so nodes do not move when urgency changes. */
  const used = (list: { id: string }[], ids: string[]) => list.map((x) => x.id).filter((id) => ids.includes(id));
  const supplierIds = used(rows.suppliers, items.flatMap((i) => i.health.materials.map((m) => m.supplierId)));
  const factoryIds = used(rows.factories, items.map((i) => i.order.factoryId));
  const buyerIds = used(rows.buyers, items.map((i) => i.order.buyerId));
  const links = (pairs: [number, number, Status][]) => {
    const worst = new Map<string, [number, number, Status]>();
    for (const [a, b, status] of pairs) {
      const before = worst.get(`${a}-${b}`);
      if (!before || RANK[status] > RANK[before[2]]) worst.set(`${a}-${b}`, [a, b, status]);
    }
    return [...worst.values()];
  };
  const factory = (id: string) => rows.factories.find((f) => f.id === id)!.name;
  const buyer = (id: string) => rows.buyers.find((b) => b.id === id)!.name;
  return {
    suppliers: supplierIds.map((id) => rows.suppliers.find((s) => s.id === id)!.name),
    factories: factoryIds.map((id) => ({ id: factory(id).replace("Unit ", "U"), name: factory(id) })),
    buyers: buyerIds.map((id) => ({ id: buyer(id).replace(/ Apparel$/, ""), name: buyer(id) })),
    supplied: links(items.flatMap((i) => i.health.materials.map((m): [number, number, Status] => [supplierIds.indexOf(m.supplierId), factoryIds.indexOf(i.order.factoryId), m.shortByNeedBy > 0 ? "risk" : "ok"]))),
    sold: links(items.map((i) => [factoryIds.indexOf(i.order.factoryId), buyerIds.indexOf(i.order.buyerId), i.status])),
  };
}

/** Money and buyer matters stay off the floor's feed. */
const OPERATOR_HIDES = new Set(["rate", "decision", "email", "condition", "reply"]);
export function changesOf(rows: Rows, items: Item[], persona: Persona, today: string): Change[] {
  const mine = new Map(items.map((i) => [i.order.id, i]));
  return rows.events
    .filter((e) => mine.has(e.orderId) && !(persona.role === "operator" && OPERATOR_HIDES.has(e.type)))
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
    .slice(0, 8)
    .map((e) => ({
      t: e.occurredAt.slice(0, 10) === today ? e.occurredAt.slice(11, 16) : dayName(e.occurredAt.slice(0, 10)).replace(/^\w+ /, ""),
      text: e.summary,
      po: mine.get(e.orderId)!.po,
      status: mine.get(e.orderId)!.status,
    }));
}
