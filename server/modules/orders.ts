/* Reads. Everything starts from the orders a persona may see, and a buyer gets
   only progress and shipment: no suppliers, messages, notes or risks. */
import { desc, eq, inArray } from "drizzle-orm";
import type { OrderDetail, OrderRow, Summary } from "../../shared/dto.js";
import type { Severity } from "../../shared/enums.js";
import type { Db } from "../db/client.js";
import * as s from "../db/schema.js";
import { addDays } from "../domain/calendar.js";
import { DEMO_TODAY, START_MINUTES, instant } from "../domain/clock.js";
import { coverage } from "../domain/materials.js";
import { Persona, canSeeOrder } from "../domain/permissions.js";
import { stageProgress } from "../domain/progress.js";

const RANK: Record<Severity, number> = { at_risk: 0, watch: 1, on_track: 2 };

async function clock(db: Db) {
  const row = await db.query.settings.findFirst({ where: eq(s.settings.key, "clock_minutes") });
  return { date: DEMO_TODAY, now: instant(DEMO_TODAY, Number(row?.value ?? START_MINUTES)) };
}

async function scopedOrders(db: Db, persona: Persona, poNumber?: string) {
  const all = await db.select().from(s.orders).where(poNumber ? eq(s.orders.poNumber, poNumber) : undefined).orderBy(s.orders.exFactoryDate, s.orders.poNumber);
  return all.filter((o) => canSeeOrder(persona, o));
}

type Order = Awaited<ReturnType<typeof scopedOrders>>[number];

async function orderRows(db: Db, persona: Persona, orders: Order[]): Promise<OrderRow[]> {
  const ids = orders.map((o) => o.id);
  const [buyers, factories, stages, reports, risks] = await Promise.all([
    db.select().from(s.buyers),
    db.select().from(s.factories),
    db.select().from(s.orderStages).where(inArray(s.orderStages.orderId, ids)),
    db.select().from(s.productionReports).where(inArray(s.productionReports.orderId, ids)),
    db.select().from(s.risks).where(inArray(s.risks.orderId, ids)),
  ]);
  return orders.map((o) => {
    const worst = risks.filter((r) => r.orderId === o.id).map((r) => r.severity).sort((a, b) => RANK[a] - RANK[b])[0];
    return {
      poNumber: o.poNumber,
      style: o.style,
      qty: o.qty,
      buyer: buyers.find((b) => b.id === o.buyerId)!.name,
      factory: factories.find((f) => f.id === o.factoryId)!.name,
      exFactoryDate: o.exFactoryDate,
      stages: stageProgress(stages.filter((x) => x.orderId === o.id), reports.filter((x) => x.orderId === o.id)),
      ...(persona.role === "buyer" ? {} : { severity: worst ?? null }),
    };
  });
}

export const listOrders = async (db: Db, persona: Persona) => orderRows(db, persona, await scopedOrders(db, persona));

async function materials(db: Db, orders: Order[]) {
  const rows = await db
    .select({ req: s.materialRequirements, supplier: s.suppliers.name })
    .from(s.materialRequirements)
    .innerJoin(s.suppliers, eq(s.suppliers.id, s.materialRequirements.supplierId))
    .where(inArray(s.materialRequirements.orderId, orders.map((o) => o.id)));
  const events = await db.select().from(s.materialEvents).where(inArray(s.materialEvents.requirementId, rows.map((r) => r.req.id)));
  return rows.map(({ req, supplier }) => ({
    poNumber: orders.find((o) => o.id === req.orderId)!.poNumber,
    item: req.item,
    colour: req.colour,
    unit: req.unit,
    supplier,
    needBy: req.needBy,
    required: req.requiredQty,
    ...coverage(req.requiredQty, req.needBy, events.filter((e) => e.requirementId === req.id)),
  }));
}

async function shipments(db: Db, orders: Order[]) {
  const rows = await db.select().from(s.shipments).where(inArray(s.shipments.orderId, orders.map((o) => o.id)));
  return orders.flatMap((o) => rows.filter((r) => r.orderId === o.id).map((r) => ({ poNumber: o.poNumber, route: r.route, exFactoryDate: o.exFactoryDate, bookingCutoff: r.bookingCutoff, etd: r.etd })));
}

async function timeline(db: Db, orders: Order[], limit: number) {
  const rows = await db
    .select({ event: s.events, actor: s.personas.name })
    .from(s.events)
    .leftJoin(s.personas, eq(s.personas.id, s.events.actorId))
    .where(inArray(s.events.orderId, orders.map((o) => o.id)))
    .orderBy(desc(s.events.occurredAt))
    .limit(limit);
  return rows.map(({ event, actor }) => ({ id: event.id, poNumber: orders.find((o) => o.id === event.orderId)!.poNumber, summary: event.summary, actor, occurredAt: event.occurredAt }));
}

export async function summary(db: Db, persona: Persona): Promise<Summary> {
  const orders = await scopedOrders(db, persona);
  const buyer = persona.role === "buyer";
  const soon = addDays(DEMO_TODAY, 14);
  return {
    clock: await clock(db),
    counts: { orders: orders.length, dueIn14Days: orders.filter((o) => o.exFactoryDate <= soon).length },
    orders: await orderRows(db, persona, orders),
    ...(buyer ? {} : { shortMaterials: (await materials(db, orders)).filter((m) => m.shortByNeedBy > 0) }),
    shipments: await shipments(db, orders),
    activity: buyer ? [] : await timeline(db, orders, 8),
  };
}

/** null for an order that does not exist or is out of scope: the two look alike. */
export async function orderDetail(db: Db, persona: Persona, poNumber: string): Promise<OrderDetail | null> {
  const orders = await scopedOrders(db, persona, poNumber);
  if (!orders.length) return null;
  const [order] = await orderRows(db, persona, orders);
  const [shipment] = await shipments(db, orders);
  const base = { clock: await clock(db), order, shipment: shipment ?? null };
  if (persona.role === "buyer") return base;
  const messages = await db
    .select({ m: s.messages, addedBy: s.personas.name })
    .from(s.messages)
    .innerJoin(s.personas, eq(s.personas.id, s.messages.addedBy))
    .where(eq(s.messages.orderId, orders[0].id))
    .orderBy(desc(s.messages.sentAt));
  return {
    ...base,
    materials: await materials(db, orders),
    /* Floor staff do not need supplier or buyer conversations. */
    ...(persona.role === "operator" ? {} : { messages: messages.map(({ m, addedBy }) => ({ id: m.id, sender: m.senderName, body: m.body, sentAt: m.sentAt, addedBy, channel: m.channel })) }),
    timeline: await timeline(db, orders, 50),
  };
}
