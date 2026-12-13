/* Writes the scenario into the database. */
import { isWorkingDay } from "../domain/calendar.js";
import type { Db } from "./client.js";
import { buildSeed } from "./scenario.js";
import * as s from "./schema.js";

export { buildSeed };

/** Restores the scenario and the clock. The AI cache (ai_calls) is left alone. */
export async function seedDb(db: Db) {
  const rows = buildSeed();
  if (rows.productionReports.some((r) => !isWorkingDay(r.reportDate))) throw new Error("seed has a report on a day off");
  const tables = [s.actions, s.risks, s.events, s.figures, s.conditions, s.dispatchConfirmations, s.orderColours, s.shipmentMilestones, s.shipments, s.materialEvents, s.materialRequirements, s.productionReports, s.orderStages, s.orders, s.personas, s.lines, s.factories, s.suppliers, s.buyers, s.settings];
  const insert = <T extends Parameters<typeof db.insert>[0]>(table: T, values: T["$inferInsert"][]) =>
    Array.from({ length: Math.ceil(values.length / 50) }, (_, i) => db.insert(table).values(values.slice(i * 50, i * 50 + 50)));
  const [first, ...rest] = [
    ...tables.map((table) => db.delete(table)),
    ...insert(s.buyers, rows.buyers),
    ...insert(s.suppliers, rows.suppliers),
    ...insert(s.factories, rows.factories),
    ...insert(s.lines, rows.lines),
    ...insert(s.personas, rows.personas),
    ...insert(s.orders, rows.orders),
    ...insert(s.orderStages, rows.orderStages),
    ...insert(s.orderColours, rows.orderColours),
    ...insert(s.figures, rows.figures),
    ...insert(s.productionReports, rows.productionReports),
    ...insert(s.materialRequirements, rows.materialRequirements),
    ...insert(s.materialEvents, rows.materialEvents),
    ...insert(s.shipments, rows.shipments),
    ...insert(s.shipmentMilestones, rows.shipmentMilestones),
    ...insert(s.events, rows.events),
    ...insert(s.settings, rows.settings),
  ];
  /* One batch is one transaction and one round trip to a remote database. */
  await db.batch([first, ...rest]);
}
