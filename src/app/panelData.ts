/* Turns the records into the rows the shared read panels draw. */
import type { Change, Shipment, Status } from "../data";
import { addWorkingDays } from "../../server/domain/calendar.js";
import { dayName, num } from "../../server/domain/format.js";
import { effectiveReports } from "../../server/domain/progress.js";
import type { Persona } from "../../server/domain/permissions.js";
import type { Rows } from "../../server/domain/rows.js";
import { TODAY } from "./store";
import type { Item } from "./world";

export function shipmentsOf(rows: Rows, items: Item[]): Shipment[] {
  return [...items]
    .filter((i) => i.status !== "ok" || i.order.exFactoryDate <= addWorkingDays(TODAY, 10))
    .flatMap((i) => {
      const s = rows.shipments.find((x) => x.orderId === i.order.id);
      if (!s) return [];
      const late = i.options.needed;
      return [{ po: i.po, route: s.route, exf: dayName(i.order.exFactoryDate), cutoff: dayName(s.bookingCutoff), etd: dayName(s.etd), status: i.status, note: late ? "Projected to miss the booked vessel" : undefined }];
    });
}

/** Sewing lines of one factory on the last working day, against their share of the plan. */
export function linesOf(rows: Rows, items: Item[], persona: Persona) {
  const factory = persona.factoryId ?? "dhk3";
  const day = addWorkingDays(TODAY, -1);
  const seen = new Set<string>();
  const lines = items
    .filter((i) => i.order.factoryId === factory)
    .sort((a, b) => a.po.localeCompare(b.po))
    .flatMap((i) => {
      const reports = effectiveReports(rows.productionReports.filter((r) => r.orderId === i.order.id && r.stage === "sewing"));
      const today = reports.filter((r) => r.reportDate === day);
      const share = rows.orderStages.find((s) => s.orderId === i.order.id && s.stage === "sewing")!.dailyPlan / Math.max(1, today.length);
      return today.flatMap((r) => {
        if (seen.has(r.lineId)) return [];
        seen.add(r.lineId);
        const pace = Math.round((r.good / share) * 100);
        const status: Status = pace < 85 ? "risk" : pace < 92 ? "warn" : "ok";
        return [{ id: r.lineId.split("-")[1], order: i.po, pace, status }];
      });
    })
    .sort((a, b) => a.id.localeCompare(b.id));
  return { lines, unit: rows.factories.find((f) => f.id === factory)!.name, when: `Reported ${dayName(day).replace(/^\w+ /, "")}` };
}

export function materialRowsOf(rows: Rows, items: Item[]) {
  return items
    .flatMap((i) => i.health.materials.map((m) => ({ i, m })))
    .filter(({ i, m }) => m.outstanding > 0 || i.po === "PO-2048")
    .sort((a, b) => b.m.shortByNeedBy - a.m.shortByNeedBy || Number(b.i.po === "PO-2048") - Number(a.i.po === "PO-2048") || b.m.outstanding - a.m.outstanding)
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

export function supplierStatusOf(items: Item[]): Record<string, Status> {
  const out: Record<string, Status> = {};
  for (const i of items) for (const m of i.health.materials) if (m.shortByNeedBy > 0) out[m.supplierId] = "risk";
  return out;
}

/** Money and buyer matters stay off the floor's feed. */
const OPERATOR_HIDES = new Set(["rate", "decision", "email", "condition"]);
export function changesOf(rows: Rows, items: Item[], persona: Persona): Change[] {
  const mine = new Map(items.map((i) => [i.order.id, i]));
  return rows.events
    .filter((e) => mine.has(e.orderId) && !(persona.role === "operator" && OPERATOR_HIDES.has(e.type)))
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
    .slice(0, 8)
    .map((e) => ({
      t: e.occurredAt.slice(0, 10) === TODAY ? e.occurredAt.slice(11, 16) : dayName(e.occurredAt.slice(0, 10)).replace(/^\w+ /, ""),
      text: e.summary,
      po: mine.get(e.orderId)!.po,
      status: mine.get(e.orderId)!.status,
    }));
}
