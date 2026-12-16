/* The records as plain objects. Types only, so nothing here loads the database. */
import type * as s from "../db/schema.js";

type Row<T extends { $inferInsert: unknown }> = T["$inferInsert"];

export type Rows = {
  buyers: Row<typeof s.buyers>[];
  suppliers: Row<typeof s.suppliers>[];
  factories: Row<typeof s.factories>[];
  lines: Row<typeof s.lines>[];
  holidays: Row<typeof s.holidays>[];
  personas: Row<typeof s.personas>[];
  orders: Row<typeof s.orders>[];
  orderStages: Row<typeof s.orderStages>[];
  productionReports: Row<typeof s.productionReports>[];
  materialRequirements: Row<typeof s.materialRequirements>[];
  materialEvents: Row<typeof s.materialEvents>[];
  orderColours: Row<typeof s.orderColours>[];
  figures: Row<typeof s.figures>[];
  conditions: Row<typeof s.conditions>[];
  approvals: Row<typeof s.approvals>[];
  dispatchConfirmations: Row<typeof s.dispatchConfirmations>[];
  shipments: Row<typeof s.shipments>[];
  departures: Row<typeof s.departures>[];
  events: Row<typeof s.events>[];
  actions: Row<typeof s.actions>[];
  settings: Row<typeof s.settings>[];
};
