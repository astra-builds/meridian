/* What leaves the server for each persona. Orders out of scope are never sent,
   and the floor gets no money, decisions, emails or conditions. */
import { canSeeOrder, type Persona } from "../domain/permissions.js";
import type { Rows } from "../domain/rows.js";

const MONEY = new Set(["fob_per_piece", "air_rate_per_kg", "sea_rate_per_kg", "overtime_cost_per_line_hour"]);
const HIDDEN_FROM_FLOOR = new Set(["rate", "decision", "email", "condition"]);

export function scopeRows(rows: Rows, persona: Persona): Rows {
  const floor = persona.role === "operator";
  const orders = rows.orders.filter((o) => canSeeOrder(persona, o));
  const ids = new Set(orders.map((o) => o.id));
  const mine = <T extends { orderId: string }>(list: T[]) => list.filter((x) => ids.has(x.orderId));
  const requirements = mine(rows.materialRequirements);
  const requirementIds = new Set(requirements.map((r) => r.id));
  const shipments = mine(rows.shipments);
  const shipmentIds = new Set(shipments.map((x) => x.id));
  const buyers = new Set(orders.map((o) => o.buyerId));
  return {
    ...rows,
    buyers: rows.buyers.filter((b) => buyers.has(b.id)),
    orders,
    orderStages: mine(rows.orderStages),
    productionReports: mine(rows.productionReports),
    materialRequirements: requirements,
    materialEvents: rows.materialEvents.filter((e) => requirementIds.has(e.requirementId)),
    orderColours: mine(rows.orderColours),
    figures: mine(rows.figures).filter((f) => !(floor && MONEY.has(f.name))),
    conditions: floor ? [] : mine(rows.conditions),
    dispatchConfirmations: mine(rows.dispatchConfirmations),
    shipments,
    shipmentMilestones: rows.shipmentMilestones.filter((m) => shipmentIds.has(m.shipmentId)),
    events: mine(rows.events).filter((e) => !(floor && HIDDEN_FROM_FLOOR.has(e.type))),
    actions: floor ? [] : mine(rows.actions),
    settings: [],
  };
}
