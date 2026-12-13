/* What has left, and whether the order is finished. */
import type { Order } from "./health.js";
import { current } from "./history.js";
import type { Rows } from "./rows.js";

export function shippingOf(rows: Pick<Rows, "departures">, order: Pick<Order, "id" | "qty">) {
  const live = current(rows.departures.filter((d) => d.orderId === order.id)).filter((d) => d.qty > 0);
  const shipped = live.reduce((sum, d) => sum + d.qty, 0);
  const closed = live.some((d) => d.final) || shipped >= order.qty;
  return { live, shipped, closed, last: live.map((d) => d.date).sort().at(-1) ?? null };
}
