/* Loads the records and saves a change. Writes are serialised: each one claims
   the current clock value, so two people saving at once cannot both pass the
   rules against the same old picture. */
import { eq, inArray, sql } from "drizzle-orm";
import type { AiMode } from "../../shared/commands.js";
import { DEMO_TODAY, MINUTES_PER_ACTION, START_MINUTES, instant } from "../domain/clock.js";
import type { Rows } from "../domain/rows.js";
import type { Db } from "../db/client.js";
import * as s from "../db/schema.js";
import type { Change } from "./commands.js";

export async function readSettings(db: Db) {
  const all = await db.select().from(s.settings);
  const get = (key: string) => all.find((x) => x.key === key)?.value;
  const mode = get("ai_mode") ?? process.env.AI_MODE;
  return {
    minutes: Number(get("clock_minutes") ?? START_MINUTES),
    epoch: get("epoch") ?? "0",
    aiMode: (mode === "off" || mode === "cached" ? mode : "live") as AiMode,
  };
}

const order = sql`rowid`;

/** Every record, in the order it was written. One batch is one round trip. */
export async function loadRows(db: Db): Promise<Rows> {
  const [buyers, suppliers, factories, lines, personas, orders, orderStages, productionReports, materialRequirements, materialEvents, orderColours, figures, conditions, dispatchConfirmations, shipments, shipmentMilestones, events, actions] = await db.batch([
    db.select().from(s.buyers).orderBy(order),
    db.select().from(s.suppliers).orderBy(order),
    db.select().from(s.factories).orderBy(order),
    db.select().from(s.lines).orderBy(order),
    db.select().from(s.personas).orderBy(order),
    db.select().from(s.orders).orderBy(order),
    db.select().from(s.orderStages).orderBy(order),
    db.select().from(s.productionReports).orderBy(order),
    db.select().from(s.materialRequirements).orderBy(order),
    db.select().from(s.materialEvents).orderBy(order),
    db.select().from(s.orderColours).orderBy(order),
    db.select().from(s.figures).orderBy(order),
    db.select().from(s.conditions).orderBy(order),
    db.select().from(s.dispatchConfirmations).orderBy(order),
    db.select().from(s.shipments).orderBy(order),
    db.select().from(s.shipmentMilestones).orderBy(order),
    db.select().from(s.events).orderBy(order),
    db.select().from(s.actions).orderBy(order),
  ]);
  return { buyers, suppliers, factories, lines, personas, orders, orderStages, productionReports, materialRequirements, materialEvents, orderColours, figures, conditions, dispatchConfirmations, shipments, shipmentMilestones, events, actions, settings: [] };
}

export const nextInstant = (minutes: number) => instant(DEMO_TODAY, minutes + MINUTES_PER_ACTION);

/** Writes the change and moves the clock in one transaction. False if someone saved first. */
export async function saveChange(db: Db, { epoch, minutes }: { epoch: string; minutes: number }, change: Change) {
  const { insert } = change;
  const statements = [
    db.update(s.settings).set({ value: String(minutes + MINUTES_PER_ACTION) }).where(eq(s.settings.key, "clock_minutes")),
    ...(insert.productionReports?.length ? [db.insert(s.productionReports).values(insert.productionReports)] : []),
    ...(insert.materialEvents?.length ? [db.insert(s.materialEvents).values(insert.materialEvents)] : []),
    ...(insert.figures?.length ? [db.insert(s.figures).values(insert.figures)] : []),
    ...(insert.conditions?.length ? [db.insert(s.conditions).values(insert.conditions)] : []),
    ...(insert.dispatchConfirmations?.length ? [db.insert(s.dispatchConfirmations).values(insert.dispatchConfirmations)] : []),
    ...(change.rejectActions.length ? [db.update(s.actions).set({ status: "rejected" }).where(inArray(s.actions.id, change.rejectActions))] : []),
    ...(insert.actions?.length ? [db.insert(s.actions).values(insert.actions)] : []),
    ...(insert.events?.length ? [db.insert(s.events).values(insert.events)] : []),
  ];
  try {
    await db.batch([db.insert(s.settings).values({ key: `write:${epoch}:${minutes}`, value: "claimed" }), ...statements]);
    return true;
  } catch (error) {
    if (/UNIQUE constraint failed|SQLITE_CONSTRAINT|SQLITE_BUSY/.test(`${error} ${(error as { cause?: unknown }).cause ?? ""}`)) return false;
    throw error;
  }
}
