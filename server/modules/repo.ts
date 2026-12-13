/* Loads the records and saves a change. Writes are serialised: each one claims
   the current clock value, so two people saving at once cannot both pass the
   rules against the same old picture. */
import { eq, inArray, sql } from "drizzle-orm";
import type { AiMode } from "../../shared/commands.js";
import { DEMO_TODAY, MINUTES_PER_ACTION, START_MINUTES, dhakaNow, instant } from "../domain/clock.js";
import type { Rows } from "../domain/rows.js";
import type { Db } from "../db/client.js";
import * as s from "../db/schema.js";
import type { Change, SetupKind } from "./outcome.js";

export async function readSettings(db: Db, now = Date.now()) {
  const all = await db.select().from(s.settings);
  const get = (key: string) => all.find((x) => x.key === key)?.value;
  const mode = get("ai_mode") ?? process.env.AI_MODE;
  const own = get("data") === "own";
  const minutes = Number(get("clock_minutes") ?? START_MINUTES);
  /* Own records use the real day; the sample keeps its frozen one. For both, the
     stored minutes count the writes, which is what serialises them. */
  const clock = own ? dhakaNow(now) : { today: DEMO_TODAY, at: instant(DEMO_TODAY, minutes + MINUTES_PER_ACTION) };
  return {
    ...clock,
    minutes,
    epoch: get("epoch") ?? "0",
    /** The records are the company's own, not the sample. */
    own,
    aiMode: (mode === "off" || mode === "cached" ? mode : "live") as AiMode,
  };
}

const order = sql`rowid`;

/** Every record, in the order it was written. One batch is one round trip. */
export async function loadRows(db: Db): Promise<Rows> {
  const [buyers, suppliers, factories, lines, holidays, personas, orders, orderStages, productionReports, materialRequirements, materialEvents, orderColours, figures, conditions, dispatchConfirmations, shipments, departures, events, actions] = await db.batch([
    db.select().from(s.buyers).orderBy(order),
    db.select().from(s.suppliers).orderBy(order),
    db.select().from(s.factories).orderBy(order),
    db.select().from(s.lines).orderBy(order),
    db.select().from(s.holidays).orderBy(s.holidays.date),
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
    db.select().from(s.departures).orderBy(order),
    db.select().from(s.events).orderBy(order),
    db.select().from(s.actions).orderBy(order),
  ]);
  return { buyers, suppliers, factories, lines, holidays, personas, orders, orderStages, productionReports, materialRequirements, materialEvents, orderColours, figures, conditions, dispatchConfirmations, shipments, departures, events, actions, settings: [] };
}

const TABLE = { buyer: s.buyers, supplier: s.suppliers, factory: s.factories, line: s.lines, person: s.personas, holiday: s.holidays } satisfies Record<SetupKind, unknown>;


/** Writes the change and moves the clock in one transaction. False if someone saved first. */
export async function saveChange(db: Db, { epoch, minutes }: { epoch: string; minutes: number }, change: Change) {
  const { insert, order: saved, setup = {}, remove } = change;
  const statements = [
    ...(setup.buyers ?? []).map((v) => db.insert(s.buyers).values(v).onConflictDoUpdate({ target: s.buyers.id, set: v })),
    ...(setup.suppliers ?? []).map((v) => db.insert(s.suppliers).values(v).onConflictDoUpdate({ target: s.suppliers.id, set: v })),
    ...(setup.factories ?? []).map((v) => db.insert(s.factories).values(v).onConflictDoUpdate({ target: s.factories.id, set: v })),
    ...(setup.lines ?? []).map((v) => db.insert(s.lines).values(v).onConflictDoUpdate({ target: s.lines.id, set: v })),
    ...(setup.personas ?? []).map((v) => db.insert(s.personas).values(v).onConflictDoUpdate({ target: s.personas.id, set: v })),
    ...(setup.holidays ?? []).map((v) => db.insert(s.holidays).values(v).onConflictDoUpdate({ target: s.holidays.id, set: v })),
    ...(remove?.kind === "factory" ? [db.delete(s.lines).where(eq(s.lines.factoryId, remove.id))] : []),
    ...(remove ? [db.delete(TABLE[remove.kind]).where(eq(TABLE[remove.kind].id, remove.id))] : []),
    ...(saved
      ? [
          db.insert(s.orders).values(saved.order).onConflictDoUpdate({ target: s.orders.id, set: saved.order }),
          db.delete(s.orderStages).where(eq(s.orderStages.orderId, saved.order.id)),
          db.insert(s.orderStages).values(saved.stages),
          db.delete(s.orderColours).where(eq(s.orderColours.orderId, saved.order.id)),
          ...(saved.colours.length ? [db.insert(s.orderColours).values(saved.colours)] : []),
          db.insert(s.shipments).values(saved.shipment).onConflictDoUpdate({ target: s.shipments.id, set: saved.shipment }),
          ...(saved.removedMaterials.length ? [db.delete(s.materialRequirements).where(inArray(s.materialRequirements.id, saved.removedMaterials))] : []),
          ...saved.materials.map((v) => db.insert(s.materialRequirements).values(v).onConflictDoUpdate({ target: s.materialRequirements.id, set: v })),
        ]
      : []),
    db.update(s.settings).set({ value: String(minutes + MINUTES_PER_ACTION) }).where(eq(s.settings.key, "clock_minutes")),
    ...(insert.productionReports?.length ? [db.insert(s.productionReports).values(insert.productionReports)] : []),
    ...(insert.materialEvents?.length ? [db.insert(s.materialEvents).values(insert.materialEvents)] : []),
    ...(insert.figures?.length ? [db.insert(s.figures).values(insert.figures)] : []),
    ...(insert.conditions?.length ? [db.insert(s.conditions).values(insert.conditions)] : []),
    ...(insert.dispatchConfirmations?.length ? [db.insert(s.dispatchConfirmations).values(insert.dispatchConfirmations)] : []),
    ...(change.rejectActions.length ? [db.update(s.actions).set({ status: "rejected" }).where(inArray(s.actions.id, change.rejectActions))] : []),
    ...(insert.departures?.length ? [db.insert(s.departures).values(insert.departures)] : []),
    ...(change.executeAction ? [db.update(s.actions).set({ status: "executed", executedAt: change.executeAction.at }).where(eq(s.actions.id, change.executeAction.id))] : []),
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
