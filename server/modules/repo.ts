/* Loads the records and saves a change. Writes are serialised: each one claims
   the current clock value, so two people saving at once cannot both pass the
   rules against the same old picture. */
import { eq, inArray, sql } from "drizzle-orm";
import type { SQLiteColumn } from "drizzle-orm/sqlite-core";
import type { AiMode } from "../../shared/commands.js";
import { DEMO_TODAY, MINUTES_PER_ACTION, START_MINUTES, dhakaNow, instant } from "../domain/clock.js";
import { addDays } from "../domain/calendar.js";
import type { Rows } from "../domain/rows.js";
import { shippingOf } from "../domain/shipping.js";
import type { Db } from "../db/client.js";
import * as s from "../db/schema.js";
import type { Change, SetupKind } from "./outcome.js";

export async function readSettings(db: Db, now = Date.now()) {
  const all = await db.select().from(s.settings).where(inArray(s.settings.key, ["ai_mode", "data", "clock_minutes", "epoch"]));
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

const written = sql`rowid`;
const RECENT_DAYS = 45;

/* How much to read. A company's history only grows, so a screen gets the orders
   in hand and the recently shipped, and a command gets the one order it changes. */
export type Reach = "all" | "lists" | { today: string; also?: string } | { po: string } | { requirementId: string };

/** The records within reach, in the order they were written. */
export async function loadRows(db: Db, reach: Reach = "all"): Promise<Rows & { older: number }> {
  const [buyers, suppliers, factories, lines, holidays, personas, orders, departures] = await db.batch([
    db.select().from(s.buyers).orderBy(written),
    db.select().from(s.suppliers).orderBy(written),
    db.select().from(s.factories).orderBy(written),
    db.select().from(s.lines).orderBy(written),
    db.select().from(s.holidays).orderBy(s.holidays.date),
    db.select().from(s.personas).orderBy(written),
    db.select().from(s.orders).orderBy(written),
    db.select().from(s.departures).orderBy(written),
  ]);
  let chosen = orders;
  if (reach === "lists") chosen = [];
  else if (typeof reach === "object" && "today" in reach) {
    const since = addDays(reach.today, -RECENT_DAYS);
    const left = Map.groupBy(departures, (d) => d.orderId);
    chosen = orders.filter((o) => {
      const { closed, last } = shippingOf({ departures: left.get(o.id) ?? [] }, o);
      return !closed || (last ?? "") >= since || o.poNumber === reach.also;
    });
  } else if (typeof reach === "object" && "po" in reach) chosen = orders.filter((o) => o.poNumber === reach.po);
  else if (typeof reach === "object") {
    const [m] = await db.select({ orderId: s.materialRequirements.orderId }).from(s.materialRequirements).where(eq(s.materialRequirements.id, reach.requirementId));
    chosen = orders.filter((o) => o.id === m?.orderId);
  }
  /* Everything is asked for plainly; a part is asked for by order. */
  const ids = chosen.map((o) => o.id);
  const whole = ids.length === orders.length;
  const mine = (column: SQLiteColumn) => (whole ? undefined : inArray(column, ids));
  const [orderStages, productionReports, materialRequirements, materialEvents, orderColours, figures, conditions, approvals, dispatchConfirmations, shipments, events, actions] = await db.batch([
    db.select().from(s.orderStages).where(mine(s.orderStages.orderId)).orderBy(written),
    db.select().from(s.productionReports).where(mine(s.productionReports.orderId)).orderBy(written),
    db.select().from(s.materialRequirements).where(mine(s.materialRequirements.orderId)).orderBy(written),
    db.select().from(s.materialEvents).where(whole ? undefined : inArray(s.materialEvents.requirementId, db.select({ id: s.materialRequirements.id }).from(s.materialRequirements).where(inArray(s.materialRequirements.orderId, ids)))).orderBy(written),
    db.select().from(s.orderColours).where(mine(s.orderColours.orderId)).orderBy(written),
    db.select().from(s.figures).where(mine(s.figures.orderId)).orderBy(written),
    db.select().from(s.conditions).where(mine(s.conditions.orderId)).orderBy(written),
    db.select().from(s.approvals).where(mine(s.approvals.orderId)).orderBy(written),
    db.select().from(s.dispatchConfirmations).where(mine(s.dispatchConfirmations.orderId)).orderBy(written),
    db.select().from(s.shipments).where(mine(s.shipments.orderId)).orderBy(written),
    db.select().from(s.events).where(mine(s.events.orderId)).orderBy(written),
    db.select().from(s.actions).where(mine(s.actions.orderId)).orderBy(written),
  ]);
  /* A screen lists only what it can open; a command still checks every PO number. */
  const listed = typeof reach === "object" && "today" in reach ? chosen : orders;
  const shown = new Set(listed.map((o) => o.id));
  return {
    buyers, suppliers, factories, lines, holidays, personas, orders: listed, orderStages, productionReports, materialRequirements, materialEvents, orderColours, figures, conditions, approvals, dispatchConfirmations, shipments,
    departures: departures.filter((d) => shown.has(d.orderId)), events, actions, settings: [], older: orders.length - listed.length,
  };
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
    ...(remove?.kind === "person" ? [db.delete(s.sessions).where(eq(s.sessions.personaId, remove.id)), db.delete(s.accounts).where(eq(s.accounts.personaId, remove.id))] : []),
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
    /* Old claims go, a hundred writes later: no request is that far behind. */
    db.delete(s.settings).where(eq(s.settings.key, `write:${epoch}:${minutes - 100 * MINUTES_PER_ACTION}`)),
    db.update(s.settings).set({ value: String(minutes + MINUTES_PER_ACTION) }).where(eq(s.settings.key, "clock_minutes")),
    ...(insert.productionReports?.length ? [db.insert(s.productionReports).values(insert.productionReports)] : []),
    ...(insert.materialEvents?.length ? [db.insert(s.materialEvents).values(insert.materialEvents)] : []),
    ...(insert.figures?.length ? [db.insert(s.figures).values(insert.figures)] : []),
    ...(insert.conditions?.length ? [db.insert(s.conditions).values(insert.conditions)] : []),
    ...(insert.approvals?.length ? [db.insert(s.approvals).values(insert.approvals)] : []),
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
