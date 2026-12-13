/* Computed views, for anything that wants answers rather than records. */
import { assess } from "../domain/health.js";
import { buildOptions } from "../domain/options.js";
import { can, type Persona } from "../domain/permissions.js";
import type { Rows } from "../domain/rows.js";
import { scopeRows } from "./scope.js";

export function listOrders(all: Rows, persona: Persona, today: string) {
  const rows = scopeRows(all, persona);
  return rows.orders.map((o) => {
    const health = assess(rows, o, today);
    return { poNumber: o.poNumber, style: o.style, severity: health.severity, slipDays: health.slipDays, projected: health.projected.likely };
  });
}

/** null for an order that does not exist or is out of scope: the two look alike. */
export function orderDetail(all: Rows, persona: Persona, poNumber: string, today: string) {
  const rows = scopeRows(all, persona);
  const order = rows.orders.find((o) => o.poNumber === poNumber);
  if (!order) return null;
  const health = assess(rows, order, today);
  const options = can(persona, "see_money", order) ? buildOptions(rows, order, health, today) : undefined;
  return {
    poNumber: order.poNumber,
    severity: health.severity,
    projected: health.projected,
    assumptions: health.assumptions,
    risks: health.risks,
    stages: health.stages,
    ...(options ? { options } : {}),
  };
}
