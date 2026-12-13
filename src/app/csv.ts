/* The order list for a spreadsheet. */
import type { Item } from "./world";

/** A cell that starts like a formula is kept as text, so a name cannot run one. */
const cell = (value: string | number) => {
  const text = typeof value === "string" && /^[=+\-@\t\r]/.test(value) ? `'${value}` : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

export function ordersCsv(items: Item[]) {
  const head = ["PO", "Buyer", "Style", "Factory", "Pieces", "Ex-factory", "Status", "Projected", "Late (working days)", "Cut", "Sewn", "Finished", "Packed", "Shipped"];
  const rows = items.map(({ order, po, buyer, factory, health }) => [
    po, buyer, order.style, factory, order.qty, order.exFactoryDate, health.closed ? "Shipped" : { at_risk: "At risk", watch: "Watch", on_track: "On track" }[health.severity],
    health.closed ? "" : (health.projected.likely ?? ""), health.slipDays, ...health.stages.map((s) => s.good), health.shipped,
  ]);
  /* The mark tells Excel the file is UTF-8. */
  return "\ufeff" + [head, ...rows].map((r) => r.map(cell).join(",")).join("\r\n");
}
